import Link from "next/link";
import { Formulaire } from "@/components/formulaires";
import { Champ, Etat, LienBouton, Partie, classeSaisie } from "@/components/ui";
import { ajouterCandidat, changerStatutCandidat, modifierCandidat, supprimerCandidat } from "@/lib/actions-candidats";
import { euros } from "@/lib/argent";
import { STATUTS_CANDIDAT, TON_CANDIDAT, libelleStatutCandidat, nomCandidat, parStatut, type Candidat } from "@/lib/candidats";
import { dateLongue } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { lienTelephone } from "@/lib/travaux";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Candidats locataires" };

function ChampsCandidat({ c }: { c?: Candidat }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Prénom"><input name="prenom" maxLength={80} defaultValue={c?.prenom ?? ""} className={classeSaisie} /></Champ>
        <Champ libelle="Nom"><input name="nom" required maxLength={120} defaultValue={c?.nom ?? ""} className={classeSaisie} /></Champ>
        <Champ libelle="Adresse e-mail"><input name="email" type="email" maxLength={254} defaultValue={c?.email ?? ""} className={classeSaisie} /></Champ>
        <Champ libelle="Téléphone"><input name="telephone" type="tel" maxLength={30} defaultValue={c?.telephone ?? ""} className={classeSaisie} /></Champ>
        <Champ libelle="Revenus mensuels déclarés (€)" aide="Ce que le candidat annonce, avant de recevoir ses justificatifs. Facultatif."><input name="revenus" inputMode="decimal" placeholder="2800" defaultValue={c?.revenus_mensuels_cents ? (c.revenus_mensuels_cents / 100).toFixed(2).replace(".", ",") : ""} className={classeSaisie} /></Champ>
        <Champ libelle="Date de visite"><input name="date_visite" type="date" defaultValue={c?.date_visite ?? ""} className={classeSaisie} /></Champ>
      </div>
      <Champ libelle="Notes"><textarea name="notes" rows={2} maxLength={1000} defaultValue={c?.notes ?? ""} className={`${classeSaisie} py-3`} /></Champ>
    </>
  );
}

export default async function Candidats({ searchParams }: { searchParams: Promise<{ lot?: string }> }) {
  const c = await contexte();
  const gerer = peutGerer(c.role);
  const demande = (await searchParams).lot;
  const supabase = await supabaseServeur();
  const [{ data: k }, { data: l }] = await Promise.all([
    supabase.from("candidats").select("id, lot_id, prenom, nom, email, telephone, statut, date_visite, revenus_mensuels_cents, notes, created_at").eq("organisation_id", c.organisation.id).order("created_at", { ascending: false }).limit(500),
    supabase.from("lots").select("id, designation, est_demo").eq("organisation_id", c.organisation.id).order("created_at"),
  ]);
  const tous = (k ?? []) as Candidat[];
  const lots = ((l ?? []) as { id: string; designation: string; est_demo: boolean }[]).filter((x) => !x.est_demo);
  const filtre = lots.some((x) => x.id === demande) ? demande : undefined;
  const candidats = filtre ? tous.filter((x) => x.lot_id === filtre) : tous;
  const nomLot = (id: string) => lots.find((x) => x.id === id)?.designation ?? "Logement";
  const avecCandidats = lots.filter((x) => tous.some((t) => t.lot_id === x.id));

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Candidats locataires</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Suivez les personnes intéressées par un logement, de la première prise de contact à votre décision. Ne gardez ici que le nécessaire, et effacez un dossier dès qu'il est clos.</p>
        {avecCandidats.length > 1 && (
          <nav aria-label="Filtrer par logement" className="-mx-5 mt-5 flex gap-2 overflow-x-auto px-5 pb-1 text-[15px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:px-0">
            <Link href="/candidats" aria-current={!filtre ? "page" : undefined} className={`shrink-0 rounded-full px-4 py-1.5 font-semibold ${!filtre ? "bg-email text-white" : "bg-page text-zinc hover:text-encre"}`}>Tous</Link>
            {avecCandidats.map((x) => <Link key={x.id} href={`/candidats?lot=${x.id}`} aria-current={filtre === x.id ? "page" : undefined} className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 font-semibold ${filtre === x.id ? "bg-email text-white" : "bg-page text-zinc hover:text-encre"}`}>{x.designation}</Link>)}
          </nav>
        )}
      </header>

      {gerer && (lots.length > 0 ? (
        <Partie titre="Nouveau candidat" id="ajouter">
          <Formulaire action={ajouterCandidat} envoyer="Ajouter le candidat" className="max-w-2xl">
            <Champ libelle="Logement concerné">
              <select name="lot" required defaultValue={filtre ?? ""} className={classeSaisie}><option value="" disabled>Choisir…</option>{lots.map((x) => <option key={x.id} value={x.id}>{x.designation}</option>)}</select>
            </Champ>
            <ChampsCandidat />
          </Formulaire>
        </Partie>
      ) : <p className="px-1 text-zinc">Ajoutez d'abord un logement pour y rattacher des candidats.</p>)}

      {candidats.length === 0 ? <p className="px-1 text-zinc">Aucun candidat pour l'instant.</p> : parStatut(candidats).map((g) => (
        <Partie key={g.code} titre={`${g.libelle} (${g.candidats.length})`}>
          <ul className="divide-y divide-filet">
            {g.candidats.map((x) => (
              <li key={x.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                  <div className="min-w-0">
                    <h3 className="break-words font-semibold">{nomCandidat(x)}</h3>
                    <p className="text-sm text-zinc">
                      {nomLot(x.lot_id)}
                      {x.date_visite ? `, visite le ${dateLongue(x.date_visite)}` : ""}
                      {x.revenus_mensuels_cents !== null ? `, revenus déclarés ${euros(x.revenus_mensuels_cents)} par mois` : ""}
                    </p>
                    {x.notes && <p className="mt-1 whitespace-pre-line text-sm text-zinc">{x.notes}</p>}
                  </div>
                  <Etat ton={TON_CANDIDAT[x.statut] ?? "neutre"}>{libelleStatutCandidat(x.statut)}</Etat>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {x.telephone && <a href={lienTelephone(x.telephone)} className="inline-flex min-h-11 items-center rounded-full bg-email-pale px-4 text-[15px] font-semibold text-email hover:bg-email hover:text-white">Appeler<span className="sr-only"> {nomCandidat(x)}</span></a>}
                  {x.email && <a href={`mailto:${x.email}`} className="inline-flex min-h-11 items-center rounded-full border border-filet px-4 text-[15px] font-semibold text-email hover:bg-email-pale">Écrire<span className="sr-only"> à {nomCandidat(x)}</span></a>}
                  {gerer && (
                    <form action={changerStatutCandidat} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={x.id} />
                      <label className="sr-only" htmlFor={`s-${x.id}`}>Statut de {nomCandidat(x)}</label>
                      <select id={`s-${x.id}`} name="statut" defaultValue={x.statut} className="min-h-11 rounded-full border border-filet bg-page px-3 text-[15px]">{STATUTS_CANDIDAT.map((s) => <option key={s.code} value={s.code}>{s.libelle}</option>)}</select>
                      <button className="min-h-11 rounded-full px-3 text-[15px] font-semibold text-email hover:bg-email-pale">Changer</button>
                    </form>
                  )}
                  {x.statut === "retenu" && gerer && <LienBouton href="/locations#ajouter" ton="contour" className="min-h-11!">Créer la location</LienBouton>}
                </div>
                {gerer && (
                  <details className="mt-2">
                    <summary className="min-h-11 cursor-pointer py-2 text-[15px] font-semibold text-email">Modifier ou effacer</summary>
                    <Formulaire action={modifierCandidat} envoyer="Enregistrer" className="mt-2 max-w-2xl"><input type="hidden" name="id" value={x.id} /><ChampsCandidat c={x} /></Formulaire>
                    <form action={supprimerCandidat} className="mt-2"><input type="hidden" name="id" value={x.id} />
                      <button className="min-h-11 rounded-full px-4 text-[15px] font-semibold text-tampon hover:bg-tampon-pale">Effacer ce candidat<span className="sr-only"> {nomCandidat(x)}</span></button>
                      <span className="ml-2 text-sm text-zinc">Ses données sont supprimées définitivement.</span></form>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </Partie>
      ))}
    </div>
  );
}
