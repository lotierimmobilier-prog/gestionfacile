import Link from "next/link";
import { notFound } from "next/navigation";
import { Formulaire } from "@/components/formulaires";
import { Bouton, Carte, Champ, Etat, Message, Partie, classeSaisie } from "@/components/ui";
import { annulerCrg, envoyerCrgLot, genererCrgLot, validerCrg } from "@/lib/actions-pro";
import { euros } from "@/lib/argent";
import { libelleBase, lignesCrg, ligneEncaissement, paragrapheDepots, type BaseHonoraires, type Crg, type SimulationCrg } from "@/lib/crg";
import { moisPrecedent } from "@/lib/crg-lot";
import { aujourdhuiParis, dateLongue, periodeLisible } from "@/lib/dates";
import { peutComptabiliser, peutGerer } from "@/lib/droits";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Comptes rendus de gestion" };

type Mandat = { id: string; numero: number; proprietaires: { civilite: string | null; prenom: string; nom: string } };
const nom = (p: Mandat["proprietaires"]) => [p.civilite, p.prenom, p.nom].filter(Boolean).join(" ");
type LigneApercu = { mandat_id: string; numero: number; proprietaire: string; email: string | null; base_honoraires: BaseHonoraires; statut: "a_generer" | "deja" | "sans_mouvement";
  crg_numero?: number; encaisse_cents?: number; honoraires_ht_cents?: number; net_cents?: number; nb_encaissements?: number };
type EtatEnvoi = "a_envoyer" | "envoye" | "echec" | "sans_adresse";
const ETAT_ENVOI: Record<EtatEnvoi, { ton: "neutre" | "ok" | "alerte" | "bloquant"; libelle: string }> = {
  a_envoyer: { ton: "alerte", libelle: "À envoyer" }, envoye: { ton: "ok", libelle: "Envoyé" },
  echec: { ton: "bloquant", libelle: "Envoi en échec" }, sans_adresse: { ton: "alerte", libelle: "Sans adresse e-mail" },
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Mois en cours : du premier jour à aujourd'hui (les encaissements du mois sont déjà saisis). */
function moisEnCours(): [string, string] {
  const jour = aujourdhuiParis();
  return [`${jour.slice(0, 7)}-01`, jour];
}

export default async function ComptesRendus({ searchParams }: { searchParams: Promise<{ mandat?: string; debut?: string; fin?: string; du?: string; au?: string }> }) {
  const c = await contexte();
  if (c.plan.edition !== "pro") notFound();
  const q = await searchParams;
  const supabase = await supabaseServeur();
  const [{ data: m }, { data: h }, { data: e }] = await Promise.all([
    supabase.from("mandats").select("id, numero, proprietaires(civilite, prenom, nom)").eq("organisation_id", c.organisation.id).order("numero"),
    supabase.from("crg").select("*").eq("organisation_id", c.organisation.id).order("numero", { ascending: false }),
    supabase.from("crg_envoi_etat").select("crg_id, statut_envoi, envoye_le, envoye_a").eq("organisation_id", c.organisation.id),
  ]);
  const mandats = (m ?? []) as unknown as Mandat[];
  const historique = (h ?? []) as Crg[];
  const envois = new Map((e ?? []).map((x) => [x.crg_id as string, x as { statut_envoi: EtatEnvoi; envoye_le: string | null; envoye_a: string | null }]));
  const [debutDefaut, finDefaut] = moisEnCours();
  const valide = (d?: string) => (d && DATE.test(d) ? d : undefined);
  const mandat = mandats.find((x) => x.id === q.mandat);
  const debut = valide(q.debut), fin = valide(q.fin);
  let s: SimulationCrg | null = null, refus: string | null = null;
  if (mandat && debut && fin) {
    const { data, error } = await supabase.rpc("simuler_crg", { p_mandat: mandat.id, p_debut: debut, p_fin: fin });
    if (error) refus = error.code?.startsWith("GF") ? error.message : "Le calcul n'a pas pu aboutir."; else s = data;
  }
  const comptable = peutComptabiliser(c.role);
  // Les encaissements ne comptent que sur les logements rattachés au mandat : sans eux, le compte rendu reste à zéro.
  let sansLogement = false;
  if (mandat && s) {
    const { count } = await supabase.from("lots").select("id", { count: "exact", head: true }).eq("organisation_id", c.organisation.id).eq("mandat_id", mandat.id).eq("est_demo", false);
    sansLogement = !count;
  }

  // Génération en lot : la période se choisit (par défaut le mois qui vient de s'achever), l'aperçu liste les mandats concernés.
  const [moisDebut, moisFin] = moisPrecedent(aujourdhuiParis());
  const du = valide(q.du), au = valide(q.au);
  let apercu: LigneApercu[] | null = null, refusLot: string | null = null;
  if (du && au) {
    const { data, error } = await supabase.rpc("apercu_crg_lot", { p_org: c.organisation.id, p_debut: du, p_fin: au });
    if (error) refusLot = error.code?.startsWith("GF") ? error.message : "L'aperçu n'a pas pu aboutir."; else apercu = (data as { mandats: LigneApercu[] }).mandats;
  }
  const aGenerer = apercu?.filter((x) => x.statut === "a_generer").length ?? 0;
  const dejaFaits = apercu?.filter((x) => x.statut === "deja").length ?? 0;
  const sansMouvement = apercu?.filter((x) => x.statut === "sans_mouvement").length ?? 0;
  const enAttente = historique.filter((x) => x.statut === "valide" && (envois.get(x.id)?.statut_envoi ?? "a_envoyer") !== "envoye");
  const peutEnvoyer = comptable || peutGerer(c.role);

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Comptes rendus de gestion</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Pour chaque mandat et chaque période : les loyers encaissés, vos honoraires, les dépenses payées, et ce qui revient au propriétaire.</p>
      </header>

      {mandats.length === 0 ? <Carte><p className="text-zinc">Inscrivez d'abord un mandat au registre pour établir un compte rendu.</p></Carte> : (
        <>
        <Partie titre="Générer les comptes rendus de tous les mandats" id="lot">
          <p className="mb-4 max-w-2xl text-[15px] text-zinc">Choisissez la période : la liste ci-dessous montre ce qui sera généré. Un mandat qui a déjà son compte rendu pour cette période est ignoré et signalé : aucun doublon.</p>
          <form method="get" action="/crg#lot" className="flex flex-wrap items-end gap-3">
            <Champ libelle="Période du"><input name="du" type="date" required defaultValue={du ?? moisDebut} className={classeSaisie} /></Champ>
            <Champ libelle="au"><input name="au" type="date" required defaultValue={au ?? moisFin} className={classeSaisie} /></Champ>
            <Bouton ton="contour">Voir les mandats concernés</Bouton>
          </form>
          {refusLot && <div className="mt-5"><Message ton="bloquant">{refusLot}</Message></div>}
          {apercu && du && au && (
            <div className="mt-6 space-y-5 border-t border-filet pt-6">
              <h3 className="text-xl font-semibold">{periodeLisible(du, au)} : {apercu.length} mandat{apercu.length > 1 ? "s" : ""} concerné{apercu.length > 1 ? "s" : ""}</h3>
              {apercu.length === 0 ? <p className="text-zinc">Aucun mandat n'était en vigueur sur cette période.</p> : (
                <ul className="divide-y divide-filet">
                  {apercu.map((x) => (
                    <li key={x.mandat_id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0 flex-1 basis-60">
                        <p className="font-semibold">Mandat n° {x.numero}, {x.proprietaire}</p>
                        <p className="chiffres text-sm text-zinc">
                          {x.statut === "deja" ? `Déjà couvert par le CRG n° ${x.crg_numero}.` : x.statut === "sans_mouvement" ? "Aucun encaissement ni dépense sur la période."
                            : `Encaissé ${euros(x.encaisse_cents ?? 0)}, honoraires ${euros(x.honoraires_ht_cents ?? 0)} HT (${libelleBase(x.base_honoraires)}), net ${euros(x.net_cents ?? 0)}.`}
                        </p>
                      </div>
                      <Etat ton={x.statut === "a_generer" ? "ok" : x.statut === "deja" ? "neutre" : "alerte"}>
                        {x.statut === "a_generer" ? "À générer" : x.statut === "deja" ? "Déjà établi, ignoré" : "Sans mouvement"}
                      </Etat>
                    </li>
                  ))}
                </ul>
              )}
              {comptable ? (
                <Formulaire action={genererCrgLot} envoyer={aGenerer ? `Générer ${aGenerer} compte${aGenerer > 1 ? "s" : ""} rendu${aGenerer > 1 ? "s" : ""}` : "Lancer la génération"} className="max-w-2xl">
                  <input type="hidden" name="debut" value={du} /><input type="hidden" name="fin" value={au} />
                  {sansMouvement > 0 && (
                    <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" name="vides" className="h-4 w-4 accent-email" />Générer aussi les {sansMouvement} mandat{sansMouvement > 1 ? "s" : ""} sans mouvement (compte rendu à zéro)</label>
                  )}
                  <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" name="envoyer" className="h-4 w-4 accent-email" />Envoyer ensuite les comptes rendus par e-mail aux propriétaires</label>
                  <p className="text-sm text-zinc">{dejaFaits > 0 ? `${dejaFaits} mandat${dejaFaits > 1 ? "s" : ""} déjà couvert${dejaFaits > 1 ? "s" : ""} ne seront pas regénérés. ` : ""}Si l'envoi d'e-mails n'est pas activé, ou si une adresse manque, les comptes rendus restent générés et marqués « à envoyer ».</p>
                </Formulaire>
              ) : <p className="text-[15px] text-zinc">Votre rôle ne permet pas de valider des comptes rendus.</p>}
            </div>
          )}
        </Partie>

        <Partie titre="Préparer un compte rendu">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <Champ libelle="Mandat">
              <select name="mandat" className={classeSaisie} defaultValue={mandat?.id ?? mandats[0].id}>
                {mandats.map((x) => <option key={x.id} value={x.id}>n° {x.numero}, {nom(x.proprietaires)}</option>)}
              </select>
            </Champ>
            <Champ libelle="Encaissements du"><input name="debut" type="date" required defaultValue={debut ?? debutDefaut} className={classeSaisie} /></Champ>
            <Champ libelle="au"><input name="fin" type="date" required defaultValue={fin ?? finDefaut} className={classeSaisie} /></Champ>
            <Bouton ton="contour">Calculer le compte rendu</Bouton>
          </form>
          {refus && <div className="mt-5"><Message ton="bloquant">{refus}</Message></div>}
          {s && mandat && (
            <div className="mt-6 max-w-2xl space-y-5 border-t border-filet pt-6">
              <h3 className="text-xl font-semibold">{nom(mandat.proprietaires)}, {periodeLisible(debut!, fin!)}</h3>
              <dl className="chiffres grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5">
                {lignesCrg({ encaisseCents: s.encaisse_cents, honorairesHtCents: s.honoraires_ht_cents, tvaCents: s.tva_cents, depensesCents: s.depenses_cents, gliCents: s.gli_cents,
                  netCents: s.net_cents, tauxHonoraires: s.taux_honoraires, tauxTva: s.taux_tva, base: s.base_honoraires, assietteCents: s.assiette_cents }).map(([libelle, montant], i, toutes) => (
                  <div key={libelle} className={`col-span-2 grid grid-cols-subgrid ${i === toutes.length - 1 ? "border-t border-filet pt-2 font-semibold" : ""}`}>
                    <dt className={i === toutes.length - 1 ? "" : "text-zinc"}>{libelle}</dt><dd className="text-right">{montant}</dd>
                  </div>
                ))}
              </dl>
              <DetailCrgEcran encaissements={s.encaissements} depots={s.depots_garantie} depotsCents={s.depots_garantie_cents} detenteur={s.depot_garantie_detenteur} base={s.base_honoraires} nbDepenses={s.depenses.length} />
              {sansLogement && (
                <Message ton="alerte">Aucun logement n'est rattaché à ce mandat : les loyers encaissés ne peuvent pas y figurer. <Link href={`/mandats/${mandat.id}`} className="font-semibold underline">Rattacher un logement depuis la fiche du mandat</Link>, puis recalculez.</Message>
              )}
              {s.net_cents < 0 && <Message ton="alerte">Le mandat est débiteur sur cette période : rien n'est reversé, le solde est reporté.</Message>}
              {comptable && (
                <Formulaire action={validerCrg} envoyer="Valider le compte rendu">
                  <input type="hidden" name="mandat" value={mandat.id} /><input type="hidden" name="debut" value={debut} /><input type="hidden" name="fin" value={fin} />
                </Formulaire>
              )}
            </div>
          )}
        </Partie>
        </>
      )}

      {enAttente.length > 0 && (
        <Partie titre="Comptes rendus à envoyer" id="a-envoyer">
          <p className="mb-4 max-w-2xl text-[15px] text-zinc">{enAttente.length} compte{enAttente.length > 1 ? "s" : ""} rendu{enAttente.length > 1 ? "s" : ""} établi{enAttente.length > 1 ? "s" : ""} et pas encore remis au propriétaire. Chacun reste téléchargeable en PDF, et figure dans l'espace en ligne du propriétaire s'il a un lien actif.</p>
          {peutEnvoyer && (
            <Formulaire action={envoyerCrgLot} envoyer={`Envoyer par e-mail (${enAttente.length})`} className="max-w-2xl">
              <p className="text-sm text-zinc">Jusqu'à 30 comptes rendus par envoi. Si l'envoi d'e-mails n'est pas activé, rien ne part et rien n'est perdu : ils restent ici.</p>
            </Formulaire>
          )}
        </Partie>
      )}

      {historique.length > 0 && (
        <Partie titre="Comptes rendus établis">
          <ul className="divide-y divide-filet">
            {historique.map((x) => {
              const sonMandat = mandats.find((y) => y.id === x.mandat_id);
              const envoi = envois.get(x.id);
              const etat = ETAT_ENVOI[envoi?.statut_envoi ?? "a_envoyer"];
              return (
                <li key={x.id} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <div className={`min-w-0 flex-1 basis-64 ${x.statut === "annule" ? "text-zinc line-through" : ""}`}>
                      <h3 className="font-semibold">CRG n° {x.numero}, {sonMandat ? nom(sonMandat.proprietaires) : "mandat"}</h3>
                      <p className="chiffres text-sm text-zinc">Du {dateLongue(x.periode_debut)} au {dateLongue(x.periode_fin)}. Reversé : {euros(x.reversement_cents)}. Honoraires sur le {libelleBase(x.base_honoraires)}.</p>
                    </div>
                    {x.statut === "annule" ? <Etat>Annulé</Etat> : (
                      <>
                        <Etat ton={etat.ton}>{etat.libelle}{envoi?.statut_envoi === "envoye" && envoi.envoye_le ? ` le ${dateLongue(envoi.envoye_le.slice(0, 10))}` : ""}</Etat>
                        <a href={`/crg/${x.id}`} target="_blank" rel="noopener" className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">
                          Compte rendu<span className="sr-only"> n° {x.numero} (PDF)</span>
                        </a>
                        {comptable && (
                          <form action={annulerCrg}>
                            <input type="hidden" name="crg" value={x.id} />
                            <button aria-label={`Annuler le CRG n° ${x.numero}`} className="rounded-full px-3 py-2 text-sm font-semibold text-tampon hover:bg-tampon-pale">Annuler</button>
                          </form>
                        )}
                      </>
                    )}
                  </div>
                  {x.statut !== "annule" && (
                    <details className="mt-2 text-[15px]">
                      <summary className="min-h-11 cursor-pointer content-center font-semibold text-email">Détail des encaissements et du dépôt de garantie<span className="sr-only"> du CRG n° {x.numero}</span></summary>
                      <div className="mt-2">
                        <DetailCrgEcran encaissements={x.detail.encaissements} depots={x.detail.depots_garantie} depotsCents={x.depots_garantie_cents} detenteur={x.depot_garantie_detenteur ?? x.detail.depot_garantie_detenteur} base={x.base_honoraires} nbDepenses={x.detail.depenses.length} />
                      </div>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        </Partie>
      )}
    </div>
  );
}

/** Le détail d'un compte rendu à l'écran : chaque encaissement avec la période de loyer qu'il règle, puis le dépôt de garantie, à part. */
function DetailCrgEcran({ encaissements, depots, depotsCents, detenteur, base, nbDepenses }: {
  encaissements: SimulationCrg["encaissements"]; depots: SimulationCrg["depots_garantie"]; depotsCents: number; detenteur: SimulationCrg["depot_garantie_detenteur"];
  base: SimulationCrg["base_honoraires"]; nbDepenses: number;
}) {
  const paragrapheDepot = paragrapheDepots(depots, depotsCents, detenteur);
  return (
    <div className="space-y-3 text-[15px]">
      {encaissements.length === 0 ? <p className="text-zinc">Aucun encaissement sur la période. {nbDepenses} dépense{nbDepenses > 1 ? "s" : ""}.</p> : (
        <div>
          <h4 className="font-semibold">Encaissements et périodes réglées</h4>
          <ul className="chiffres mt-1 list-disc space-y-1 pl-5 text-zinc">
            {encaissements.map((x, i) => <li key={i}>{ligneEncaissement(x, base)}</li>)}
          </ul>
        </div>
      )}
      {paragrapheDepot && <div><h4 className="font-semibold">Dépôt de garantie (à part)</h4><p className="mt-1 text-zinc">{paragrapheDepot}</p></div>}
    </div>
  );
}
