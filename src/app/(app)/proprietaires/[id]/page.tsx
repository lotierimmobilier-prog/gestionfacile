import Link from "next/link";
import { notFound } from "next/navigation";
import { Formulaire } from "@/components/formulaires";
import { adresseDe } from "@/components/logements";
import { Carte, Champ, Etat, Partie, classeSaisie } from "@/components/ui";
import { modifierProprietaire, rattacherLot } from "@/lib/actions-pro";
import { euros } from "@/lib/argent";
import { estEnCours } from "@/lib/bail-en-cours";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Fiche du propriétaire" };

type Fiche = { id: string; civilite: string | null; prenom: string; nom: string; email: string | null; telephone: string | null; adresse: string | null; code_postal: string | null; ville: string | null; iban_fin: string | null;
  mandats: { id: string; numero: number; date_debut: string; taux_honoraires: number }[] };
type Lot = { id: string; designation: string; adresse: string | null; code_postal: string | null; ville: string | null; mandat_id: string | null };
type Bail = { id: string; lot_id: string; statut: string; date_fin: string | null; loyer_cents: number; charges_cents: number; bail_parties: { locataires: { id: string; prenom: string; nom: string } }[] };

export default async function FicheProprietaire({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await contexte();
  if (c.plan.edition !== "pro" || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("proprietaires").select("id, civilite, prenom, nom, email, telephone, adresse, code_postal, ville, iban_fin, mandats(id, numero, date_debut, taux_honoraires)")
    .eq("organisation_id", c.organisation.id).eq("id", id).maybeSingle();
  if (!data) notFound();
  const p = data as unknown as Fiche;
  const mandatIds = p.mandats.map((m) => m.id);
  const { data: lotsLus } = mandatIds.length ? await supabase.from("lots").select("id, designation, adresse, code_postal, ville, mandat_id").in("mandat_id", mandatIds).eq("est_demo", false) : { data: [] };
  const lots = (lotsLus ?? []) as Lot[];
  const { data: bauxLus } = lots.length ? await supabase.from("baux").select("id, lot_id, statut, date_fin, loyer_cents, charges_cents, bail_parties(locataires(id, prenom, nom))").in("lot_id", lots.map((l) => l.id)).eq("statut", "actif") : { data: [] };
  const baux = ((bauxLus ?? []) as unknown as Bail[]).filter((b) => estEnCours(b, aujourdhuiParis()));
  // Logements qu'on peut lui attribuer : sans propriétaire et sans location (le rattachement se fait avant la première location).
  const [{ data: tousLots }, { data: tousBaux }] = await Promise.all([
    supabase.from("lots").select("id, designation, adresse, code_postal, ville, mandat_id").eq("organisation_id", c.organisation.id).eq("est_demo", false).is("mandat_id", null).order("designation"),
    supabase.from("baux").select("lot_id, statut, date_fin").eq("organisation_id", c.organisation.id).eq("est_demo", false),
  ]);
  // Logement « loué » : location EN COURS seulement (un bail terminé ne bloque plus le rattachement, comme rattacher_lot).
  const loues = new Set((tousBaux ?? []).filter((b) => estEnCours(b as { statut: string; date_fin: string | null }, aujourdhuiParis())).map((b) => b.lot_id as string));
  const libres = ((tousLots ?? []) as Lot[]).filter((l) => !loues.has(l.id));
  const loyerMensuel = baux.reduce((s, b) => s + b.loyer_cents + b.charges_cents, 0);
  const gerer = peutGerer(c.role);
  const nom = [p.civilite, p.prenom, p.nom].filter(Boolean).join(" ");

  return (
    <div className="space-y-8">
      <header className="px-1">
        <Link href="/proprietaires" className="font-semibold underline">← Tous les propriétaires</Link>
        <h1 className="mt-3 text-[32px] sm:text-[44px]">{nom}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-3 text-lg text-zinc">
          {p.mandats.map((m) => <Link key={m.id} href={`/mandats/${m.id}`}><Etat ton="marque">Mandat n° {m.numero}</Etat></Link>)}
          {lots.length} logement{lots.length > 1 ? "s" : ""} · {baux.length} location{baux.length > 1 ? "s" : ""} en cours{loyerMensuel > 0 ? ` · ${euros(loyerMensuel)} de loyers et charges par mois` : ""}
        </p>
      </header>

      <Partie titre="Coordonnées">
        <Formulaire action={modifierProprietaire} envoyer="Enregistrer le propriétaire" className="max-w-2xl">
          <fieldset disabled={!gerer} className="space-y-4">
            <input type="hidden" name="proprietaire" value={p.id} /><input type="hidden" name="civilite" value={p.civilite ?? ""} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Prénom"><input name="prenom" defaultValue={p.prenom} className={classeSaisie} /></Champ>
              <Champ libelle="Nom ou raison sociale"><input name="nom" required defaultValue={p.nom} className={classeSaisie} /></Champ>
              <Champ libelle="E-mail"><input name="email" type="email" defaultValue={p.email ?? ""} className={classeSaisie} /></Champ>
              <Champ libelle="Téléphone"><input name="telephone" type="tel" defaultValue={p.telephone ?? ""} className={classeSaisie} /></Champ>
            </div>
            <Champ libelle="Adresse"><input name="adresse" defaultValue={p.adresse ?? ""} className={classeSaisie} /></Champ>
            <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
              <Champ libelle="Code postal"><input name="code_postal" inputMode="numeric" defaultValue={p.code_postal ?? ""} className={classeSaisie} /></Champ>
              <Champ libelle="Ville"><input name="ville" defaultValue={p.ville ?? ""} className={classeSaisie} /></Champ>
            </div>
          </fieldset>
        </Formulaire>
        <p className="mt-4 text-[15px] text-zinc">{p.iban_fin ? `Reversements sur l'IBAN se terminant par ${p.iban_fin}.` : "IBAN à renseigner pour ses virements."} <Link href={p.mandats[0] ? `/mandats/${p.mandats[0].id}` : "/mandats"} className="font-semibold text-email underline-offset-4 hover:underline">Le gérer dans la fiche du mandat</Link>, avec son espace en ligne.</p>
      </Partie>

      <Partie titre="Logements et locations">
        {lots.length === 0 ? <Carte><p className="text-zinc">Aucun logement n'est rattaché à ce propriétaire. Rattachez-en depuis la fiche du mandat ou la fiche d'un logement.</p></Carte> : (
          <ul className="space-y-3">
            {lots.map((l) => {
              const bail = baux.find((b) => b.lot_id === l.id);
              const locataires = bail?.bail_parties.map((x) => x.locataires) ?? [];
              return (
                <li key={l.id}>
                  <Carte className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold"><Link href={`/biens/${l.id}`} className="underline-offset-4 hover:text-email hover:underline">{adresseDe(l) || l.designation}</Link></p>
                      <p className="chiffres mt-1 text-[15px] text-zinc">
                        {bail ? <>{locataires.map((t, i) => <span key={t.id}>{i > 0 ? " et " : ""}<Link href={`/locataires/${t.id}`} className="underline-offset-4 hover:text-email hover:underline">{[t.prenom, t.nom].filter(Boolean).join(" ")}</Link></span>)} · {euros(bail.loyer_cents + bail.charges_cents)} par mois</> : "Libre : aucune location en cours"}
                      </p>
                    </div>
                    {bail ? <Link href={`/locations/${bail.id}`} className="font-semibold text-email">Ouvrir la location →</Link> : <Etat>Libre</Etat>}
                  </Carte>
                </li>
              );
            })}
          </ul>
        )}
        {gerer && p.mandats.length > 0 && (
          <div className="mt-6 rounded-2xl bg-lave p-4">
            <h3 className="font-semibold">Attribuer un logement à ce propriétaire</h3>
            {libres.length === 0 ? <p className="mt-1 text-[15px] text-zinc">Aucun logement libre : tous sont déjà attribués à un propriétaire ou loués. Ajoutez un logement depuis la page Biens.</p> : (
              <Formulaire action={rattacherLot} envoyer="Attribuer ce logement" className="mt-3 flex flex-wrap items-end gap-3 space-y-0!">
                {p.mandats.length === 1 ? <input type="hidden" name="mandat" value={p.mandats[0].id} /> : (
                  <Champ libelle="Mandat"><select name="mandat" className={classeSaisie}>{p.mandats.map((m) => <option key={m.id} value={m.id}>Mandat n° {m.numero}</option>)}</select></Champ>
                )}
                <Champ libelle="Logement">
                  <select name="lot" defaultValue="" className={classeSaisie}>
                    <option value="" disabled>Choisir…</option>
                    {libres.map((l) => <option key={l.id} value={l.id}>{l.designation}{adresseDe(l) ? ` : ${adresseDe(l)}` : ""}</option>)}
                  </select>
                </Champ>
              </Formulaire>
            )}
          </div>
        )}
        <p className="mt-4 text-[15px] text-zinc">{p.mandats.map((m) => `Mandat n° ${m.numero} depuis le ${dateLongue(m.date_debut)}`).join(" · ")}.</p>
      </Partie>
    </div>
  );
}
