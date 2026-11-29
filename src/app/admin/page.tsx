import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Formulaire } from "@/components/formulaires";
import { LogoProduit } from "@/components/marque";
import { Carte, Etat } from "@/components/ui";
import { changerLotsGratuits, changerOffre, changerStockage, effacerCle, enregistrerCle, enregistrerIndice, reglerOptionPro } from "@/lib/actions-admin";
import { etatIntegrations, type Stockee } from "@/lib/integrations";
import { dateLongue } from "@/lib/dates";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Plan, StatutAbonnement, TypeOrganisation } from "@/lib/types";

export const metadata = { title: "Administration", robots: { index: false, follow: false } };

type Compte = {
  id: string; nom: string; type: TypeOrganisation; cree_le: string;
  plan_code: string; statut: StatutAbonnement; essai_fin: string | null; lots: number; membres: number;
};
const TYPES: Record<TypeOrganisation, string> = { particulier: "Particulier", sci: "SCI ou indivision", agence: "Agence" };
const STATUTS: Record<StatutAbonnement, { libelle: string; ton: "ok" | "alerte" | "neutre" | "bloquant" }> = {
  actif: { libelle: "Actif", ton: "ok" }, essai: { libelle: "Essai", ton: "alerte" },
  suspendu: { libelle: "Suspendu", ton: "bloquant" }, resilie: { libelle: "Résilié", ton: "neutre" },
};
const champ = "min-h-10 rounded-full border border-filet bg-page px-3 text-sm";

export default async function Administration() {
  const supabase = await supabaseServeur();
  const { data: cles } = await supabase.rpc("admin_secrets_visibles");
  const stockees = (cles ?? []) as Stockee[];
  const { data: optionsLues } = await supabase.from("options_pro").select("code, libelle, supplement_mensuel_cents, actif").order("ordre");
  const options = (optionsLues ?? []) as { code: string; libelle: string; supplement_mensuel_cents: number; actif: boolean }[];
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/connexion");
  // Page introuvable pour qui n'administre pas : on ne révèle pas son existence.
  const { data: admin } = await supabase.rpc("est_admin_plateforme");
  if (!admin) notFound();

  const { data: demandesLues } = await supabase.rpc("admin_demandes_offre");
  const demandes = (demandesLues ?? []) as { organisation_id: string; nom: string; plan_code: string; offre_souhaitee: string; lots_souhaites: number; demande_le: string }[];
  const [{ data: comptes }, { data: plans }, { data: indicesLus }] = await Promise.all([
    supabase.rpc("admin_organisations"), supabase.from("plans").select("code, nom, lots_max, stockage_max_octets").order("ordre"),
    supabase.from("indices").select("code, annee, trimestre, valeur, publie_le").eq("zone", "metropole").order("annee", { ascending: false }).order("trimestre", { ascending: false }).limit(60),
  ]);
  const indices = (indicesLus ?? []) as { code: string; annee: number; trimestre: number; valeur: number; publie_le: string }[];
  const liste = (comptes ?? []) as Compte[];
  const offres = (plans ?? []) as (Pick<Plan, "code" | "nom" | "lots_max"> & { stockage_max_octets: number })[];
  const lotsGratuits = offres.find((o) => o.code === "gratuit")?.lots_max ?? 2;
  const auDessus = liste.filter((c) => c.plan_code === "gratuit" && c.lots > lotsGratuits).length;
  const total = (type?: TypeOrganisation) => liste.filter((c) => !type || c.type === type).length;

  return (
    <div className="min-h-screen bg-lave">
      <header className="bg-page">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 md:px-8">
          <Link href="/admin"><LogoProduit /></Link>
          <Link href="/tableau-de-bord" className="text-[15px] font-semibold text-email underline-offset-4 hover:underline">Retour à mon espace</Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-8 px-5 py-8 md:px-8 md:py-10">
        <div className="px-1">
          <h1 className="text-[32px] sm:text-[44px]">Administration</h1>
          <p className="mt-2 text-lg text-zinc">
            {total()} compte{total() > 1 ? "s" : ""} : {total("particulier")} particulier{total("particulier") > 1 ? "s" : ""}, {total("sci")} SCI, {total("agence")} agence{total("agence") > 1 ? "s" : ""}.
            Vous réglez ici l'offre de chaque compte ; leurs données restent privées.
          </p>
        </div>

        {demandes.length > 0 && (
          <Carte>
            <h2 className="flex flex-wrap items-center gap-x-3 text-xl">Demandes d'offre<Etat ton="alerte">{demandes.length} à traiter</Etat></h2>
            <p className="mt-1 text-[15px] text-zinc">Des titulaires ont choisi une offre et un nombre de logements. Activez l'offre dans la liste des comptes : la demande disparaît alors.</p>
            <ul className="mt-3 divide-y divide-filet text-[15px]">
              {demandes.map((d) => <li key={d.organisation_id} className="py-2"><strong>{d.nom}</strong> : de {d.plan_code} à {d.offre_souhaitee}, {d.lots_souhaites} logement{d.lots_souhaites > 1 ? "s" : ""}, le {dateLongue(d.demande_le.slice(0, 10))}</li>)}
            </ul>
          </Carte>
        )}

        <span id="offre-gratuite" className="block scroll-mt-24" />
        <Carte>
          <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl">Offre gratuite<Etat ton="neutre">{lotsGratuits} logement{lotsGratuits > 1 ? "s" : ""} aujourd'hui</Etat></h2>
          <p className="mt-1 max-w-2xl text-[15px] text-zinc">
            Nombre de logements compris sans payer. Le changement vaut tout de suite pour tous les comptes gratuits et sur les pages publiques.
            Si vous baissez la limite, les comptes qui la dépassent gardent leurs logements mais ne peuvent plus en ajouter.
            {auDessus > 0 && ` ${auDessus} compte${auDessus > 1 ? "s gratuits dépassent" : " gratuit dépasse"} la limite actuelle.`}
          </p>
          <Formulaire key={lotsGratuits} action={changerLotsGratuits} envoyer="Enregistrer la limite" className="mt-4 flex flex-wrap items-end gap-3 space-y-0!">
            <label className="text-sm font-semibold">Logements gratuits
              <input name="lots" type="number" min={1} max={50} step={1} required defaultValue={lotsGratuits} className={`mt-1 block w-28 ${champ}`} />
            </label>
          </Formulaire>
        </Carte>

        <span id="options-pro" className="block scroll-mt-24" />
        <Carte>
          <h2 className="text-xl">Offre Pro Agence : suppléments mensuels par option</h2>
          <p className="mt-1 max-w-3xl text-[15px] text-zinc">Le prix de base suit le nombre de logements ; chaque option ajoute son supplément, en euros TTC par mois. Laissez 0 pour une option incluse. Décochée, une option n'est plus proposée sur le site. Chaque changement s'enregistre tout seul et se voit aussitôt sur la page « Pour les pros ».</p>
          <ul className="mt-4 divide-y divide-filet">
            {options.map((o) => (
              <li key={o.code} className="py-3 first:pt-0 last:pb-0">
                <Formulaire auto action={reglerOptionPro} envoyer="Enregistrer" className="flex flex-wrap items-center gap-x-5 gap-y-2 space-y-0!">
                  <input type="hidden" name="code" value={o.code} />
                  <span className="min-w-0 flex-1 basis-56 font-semibold">{o.libelle}</span>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="actif" defaultChecked={o.actif} className="h-5 w-5 accent-(--color-email)" />Proposée</label>
                  <label className="flex items-center gap-2 text-sm">Supplément (€ par mois)
                    <input name="supplement" inputMode="decimal" defaultValue={o.supplement_mensuel_cents ? String((o.supplement_mensuel_cents / 100).toFixed(2)).replace(".", ",") : "0"} className={`w-28 ${champ}`} />
                  </label>
                </Formulaire>
              </li>
            ))}
          </ul>
        </Carte>

        <span id="services" className="block scroll-mt-24" />
        <Carte>
          <h2 className="text-xl">Services externes (clés API)</h2>
          <p className="mt-1 max-w-3xl text-[15px] text-zinc">Collez ici les clés Stripe et DocuSeal. Elles sont chiffrées par le serveur avant d'être gardées et ne s'affichent jamais : on ne voit que les quatre derniers caractères. Pour changer une clé, collez-en une nouvelle.</p>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {etatIntegrations(stockees).map((i) => (
              <div key={i.code} className="rounded-2xl border border-filet p-4">
                <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">{i.nom}<Etat ton={i.actif ? "ok" : "neutre"}>{i.actif ? "Prêt" : "À régler"}</Etat></p>
                <p className="mt-1 text-sm text-zinc">{i.role}</p>
                <ul className="mt-4 space-y-5">
                  {i.cles.map((c) => (
                    <li key={c.cle}>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                        <code className="font-semibold">{c.cle}</code>
                        {c.source === "administration" ? <Etat ton="ok">Enregistrée, …{c.fin}</Etat> : c.source === "serveur" ? <Etat ton="ok">Réglée sur le serveur</Etat> : <Etat ton={c.obligatoire ? "alerte" : "neutre"}>{c.obligatoire ? "Manquante" : "Facultative"}</Etat>}
                      </p>
                      <p className="mt-1 text-sm text-zinc">{c.aide}</p>
                      <Formulaire action={enregistrerCle} envoyer={c.source === "administration" ? "Remplacer" : "Enregistrer"} className="mt-2 flex flex-wrap items-start gap-2 space-y-0!">
                        <input type="hidden" name="cle" value={c.cle} />
                        <label className="sr-only" htmlFor={`cle-${c.cle}`}>Valeur de {c.cle}</label>
                        <input id={`cle-${c.cle}`} name="valeur" type="password" autoComplete="off" spellCheck={false} placeholder="Coller la clé" className={`min-w-0 flex-1 basis-48 ${champ}`} />
                      </Formulaire>
                      {c.source === "administration" && (
                        <form action={effacerCle} className="mt-1"><input type="hidden" name="cle" value={c.cle} />
                          <button className="rounded-full px-3 py-1.5 text-sm font-semibold text-tampon hover:bg-tampon-pale">Effacer cette clé<span className="sr-only"> {c.cle}</span></button></form>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Carte>

        <span id="indices" className="block scroll-mt-24" />
        <Carte>
          <h2 className="text-xl">Indices de révision des loyers</h2>
          <p className="mt-1 max-w-2xl text-[15px] text-zinc">
            L'IRL (logements) et l'ILC (locaux commerciaux), publiés chaque trimestre par l'Insee. Recopiez la valeur exacte de la publication officielle : aucun indice d'ILC
            n'est préenregistré, et tant qu'il manque, la révision d'un bail commercial l'annonce sans rien calculer. Une révision demande l'indice du trimestre de référence
            de l'année en cours et celui de l'année précédente.
          </p>
          <Formulaire action={enregistrerIndice} envoyer="Enregistrer l'indice" className="mt-4 flex flex-wrap items-end gap-3 space-y-0!">
            <label className="text-sm font-semibold">Indice
              <select name="code" defaultValue="ILC" className={`mt-1 block ${champ}`}><option value="ILC">ILC (commercial)</option><option value="IRL">IRL (habitation)</option></select>
            </label>
            <label className="text-sm font-semibold">Année<input name="annee" type="number" min={1990} max={2100} required className={`mt-1 block w-24 ${champ}`} /></label>
            <label className="text-sm font-semibold">Trimestre
              <select name="trimestre" defaultValue="1" className={`mt-1 block ${champ}`}>{[1, 2, 3, 4].map((t) => <option key={t} value={t}>{t}</option>)}</select>
            </label>
            <label className="text-sm font-semibold">Valeur<input name="valeur" inputMode="decimal" required placeholder="148,06" className={`mt-1 block w-28 ${champ}`} /></label>
            <label className="text-sm font-semibold">Publié le<input name="publie_le" type="date" required className={`mt-1 block ${champ}`} /></label>
          </Formulaire>
          <p className="mt-4 text-sm text-zinc">
            Déjà enregistrés : {indices.length === 0 ? "aucun." : ["IRL", "ILC"].map((c) => {
              const l = indices.filter((x) => x.code === c);
              return `${c} : ${l.length === 0 ? "aucun" : l.slice(0, 4).map((x) => `${x.trimestre === 1 ? "1er" : `${x.trimestre}e`} trim. ${x.annee} = ${Number(x.valeur).toFixed(2).replace(".", ",")}`).join(", ")}`;
            }).join(". ") + "."}
          </p>
        </Carte>

        <span id="stockage" className="block scroll-mt-24" />
        <Carte>
          <h2 className="text-xl">Espace de documents par offre</h2>
          <p className="mt-1 max-w-2xl text-[15px] text-zinc">Place accordée à chaque compte pour ses PDF (2 Mo au plus par fichier). Les documents sont gardés dans la base : cette limite en maîtrise la taille et donc le coût. Baisser une limite ne supprime rien : les comptes qui la dépassent ne peuvent plus déposer.</p>
          <ul className="mt-4 grid gap-4 sm:grid-cols-3">
            {offres.map((o) => (
              <li key={o.code}>
                <Formulaire key={`${o.code}-${o.stockage_max_octets}`} action={changerStockage} envoyer="Enregistrer" className="flex flex-wrap items-end gap-3 space-y-0!">
                  <input type="hidden" name="plan" value={o.code} />
                  <label className="text-sm font-semibold">{o.nom}, en Mo
                    <input name="mo" type="number" min={0} max={5120} step={1} required defaultValue={Math.round(o.stockage_max_octets / 1048576)} aria-label={`Espace de l'offre ${o.nom} (Mo)`} className={`mt-1 block w-28 ${champ}`} />
                  </label>
                </Formulaire>
              </li>
            ))}
          </ul>
        </Carte>

        <span id="comptes" className="block scroll-mt-24" />
        {liste.length === 0 ? <Carte><p className="text-zinc">Aucun compte pour l'instant.</p></Carte> : (
          <ul className="space-y-4">
            {liste.map((c) => (
              <li key={c.id}>
                <Carte className="grid gap-x-8 gap-y-4 lg:grid-cols-[1fr_auto] lg:items-center">
                  <div>
                    <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl">
                      {c.nom}<Etat ton={STATUTS[c.statut].ton}>{STATUTS[c.statut].libelle}</Etat>
                    </h2>
                    <p className="mt-1 text-[15px] text-zinc">
                      {TYPES[c.type]}, {c.lots} logement{c.lots > 1 ? "s" : ""}, {c.membres} membre{c.membres > 1 ? "s" : ""}.
                      Ouvert le {dateLongue(c.cree_le.slice(0, 10))}.
                      {c.statut === "essai" && c.essai_fin && ` Essai jusqu'au ${dateLongue(c.essai_fin)}.`}
                    </p>
                  </div>
                  <Formulaire action={changerOffre} envoyer="Appliquer" className="flex flex-wrap items-end gap-3 space-y-0!">
                    <input type="hidden" name="organisation" value={c.id} />
                    <label className="text-sm font-semibold">Offre
                      <select key={c.plan_code} name="plan" defaultValue={c.plan_code} aria-label={`Offre de ${c.nom}`} className={`mt-1 block ${champ}`}>
                        {offres.map((o) => <option key={o.code} value={o.code}>{o.nom}</option>)}
                      </select>
                    </label>
                    <label className="text-sm font-semibold">Statut
                      <select key={c.statut} name="statut" defaultValue={c.statut} aria-label={`Statut de ${c.nom}`} className={`mt-1 block ${champ}`}>
                        {Object.entries(STATUTS).map(([v, s]) => <option key={v} value={v}>{s.libelle}</option>)}
                      </select>
                    </label>
                    <label className="text-sm font-semibold">Fin d'essai
                      <input key={c.essai_fin ?? "-"} type="date" name="essai_fin" defaultValue={c.essai_fin ?? ""} aria-label={`Fin d'essai de ${c.nom}`} className={`mt-1 block ${champ}`} />
                    </label>
                  </Formulaire>
                </Carte>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
