import Link from "next/link";
import { Formulaire } from "@/components/formulaires";
import { Champ, Etat, Partie, classeSaisie } from "@/components/ui";
import { ajouterIntervention, changerEtatIntervention } from "@/lib/actions-travaux";
import { euros } from "@/lib/argent";
import { dateLongue } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import { NATURES_TRAVAUX, STATUTS_TRAVAUX, TON_STATUT, libelleNature, libelleStatut, type Contact, type Intervention } from "@/lib/travaux";

export const metadata = { title: "Travaux et interventions" };

export default async function Travaux({ searchParams }: { searchParams: Promise<{ etat?: string }> }) {
  const c = await contexte();
  const gerer = peutGerer(c.role);
  const demande = (await searchParams).etat;
  const filtre = STATUTS_TRAVAUX.some((s) => s.code === demande) ? demande : undefined;
  const supabase = await supabaseServeur();
  const [{ data: i }, { data: l }, { data: k }] = await Promise.all([
    supabase.from("interventions").select("id, lot_id, bail_id, contact_id, titre, description, nature, statut, date_prevue, date_realisee, cout_cents, created_at, origine").eq("organisation_id", c.organisation.id).order("created_at", { ascending: false }),
    supabase.from("lots").select("id, designation, est_demo").eq("organisation_id", c.organisation.id).order("created_at"),
    supabase.from("contacts").select("id, nom, categorie").eq("organisation_id", c.organisation.id).order("nom"),
  ]);
  const toutes = (i ?? []) as Intervention[];
  const interventions = filtre ? toutes.filter((x) => x.statut === filtre) : toutes;
  const lots = ((l ?? []) as { id: string; designation: string; est_demo: boolean }[]).filter((x) => !x.est_demo);
  const contacts = (k ?? []) as Pick<Contact, "id" | "nom" | "categorie">[];
  const nomLot = (id: string) => (l as { id: string; designation: string }[] | null)?.find((x) => x.id === id)?.designation ?? "Logement";
  const nomContact = (id: string | null) => contacts.find((x) => x.id === id)?.nom;
  const compte = (code: string) => toutes.filter((x) => x.statut === code).length;
  const totalTermine = toutes.filter((x) => x.statut === "termine").reduce((s, x) => s + (x.cout_cents ?? 0), 0);

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-4xl sm:text-[44px]">Travaux et interventions</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Les réparations, l'entretien et les visites de vos logements : qui intervient, quand, pour combien, avec les photos et les factures.</p>
        <nav aria-label="Filtrer par état" className="-mx-5 mt-5 flex gap-2 overflow-x-auto px-5 pb-1 text-[15px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:px-0">
          <Link href="/travaux" aria-current={!filtre ? "page" : undefined} className={`shrink-0 rounded-full px-4 py-1.5 font-semibold ${!filtre ? "bg-email text-white" : "bg-page text-zinc hover:text-encre"}`}>Toutes ({toutes.length})</Link>
          {STATUTS_TRAVAUX.map((s) => <Link key={s.code} href={`/travaux?etat=${s.code}`} aria-current={filtre === s.code ? "page" : undefined} className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 font-semibold ${filtre === s.code ? "bg-email text-white" : "bg-page text-zinc hover:text-encre"}`}>{s.libelle} ({compte(s.code)})</Link>)}
        </nav>
      </header>

      {gerer && (lots.length > 0 ? (
        <Partie titre="Nouvelle intervention" id="ajouter">
          <Formulaire action={ajouterIntervention} envoyer="Créer l'intervention" className="max-w-2xl">
            <Champ libelle="Que faut-il faire ?"><input name="titre" required maxLength={160} placeholder="Fuite sous l'évier de la cuisine" className={classeSaisie} /></Champ>
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Logement">
                <select name="lot" required defaultValue="" className={classeSaisie}>
                  <option value="" disabled>Choisir…</option>
                  {lots.map((x) => <option key={x.id} value={x.id}>{x.designation}</option>)}
                </select>
              </Champ>
              <Champ libelle="Nature">
                <select name="nature" defaultValue="reparation" className={classeSaisie}>{NATURES_TRAVAUX.map((n) => <option key={n.code} value={n.code}>{n.libelle}</option>)}</select>
              </Champ>
              <Champ libelle="Qui intervient ?" aide="Un contact de votre carnet d'adresses. Vous pouvez le choisir plus tard.">
                <select name="contact" defaultValue="" className={classeSaisie}>
                  <option value="">Pas encore choisi</option>
                  {contacts.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
                </select>
              </Champ>
              <Champ libelle="Date prévue"><input name="date_prevue" type="date" className={classeSaisie} /></Champ>
              <Champ libelle="Coût estimé ou réel (€)"><input name="cout" inputMode="decimal" placeholder="180" className={classeSaisie} /></Champ>
            </div>
          </Formulaire>
        </Partie>
      ) : <p className="px-1 text-zinc">Ajoutez d'abord un logement pour pouvoir y rattacher des interventions.</p>)}

      <Partie titre={filtre ? libelleStatut(filtre) : "Toutes les interventions"}>
        {interventions.length === 0 ? <p className="text-zinc">{toutes.length === 0 ? "Aucune intervention pour l'instant." : "Aucune intervention dans cet état."}</p> : (
          <ul className="space-y-3 md:space-y-0 md:divide-y md:divide-filet">
            {interventions.map((x) => (
              <li key={x.id} className="rounded-2xl border border-filet p-4 md:rounded-none md:border-0 md:px-0 md:py-4 md:first:pt-0 md:last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                  <div className="min-w-0">
                    <h3 className="break-words font-semibold"><Link href={`/travaux/${x.id}`} className="underline-offset-4 hover:text-email hover:underline">{x.titre}</Link></h3>
                    <p className="mt-1 text-sm text-zinc">
                      {nomLot(x.lot_id)}, {libelleNature(x.nature).toLowerCase()}
                      {nomContact(x.contact_id) ? `, ${nomContact(x.contact_id)}` : ""}
                      {x.date_realisee ? `, réalisée le ${dateLongue(x.date_realisee)}` : x.date_prevue ? `, prévue le ${dateLongue(x.date_prevue)}` : ""}
                      {x.cout_cents !== null ? `, ${euros(x.cout_cents)}` : ""}
                    </p>
                  </div>
                  <span className="flex flex-wrap items-center gap-2">
                    {x.origine === "locataire" && <Etat ton="neutre">Signalée par le locataire</Etat>}
                    <Etat ton={TON_STATUT[x.statut] ?? "neutre"}>{libelleStatut(x.statut)}</Etat>
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={`/travaux/${x.id}`} className="inline-flex min-h-11 items-center rounded-full bg-email-pale px-4 text-[15px] font-semibold text-email hover:bg-email hover:text-white">Ouvrir la fiche<span className="sr-only"> : {x.titre}</span></Link>
                  {gerer && x.statut === "demande" && <EtatBouton id={x.id} statut="a_faire" libelle="Accepter la demande" nom={x.titre} />}
                  {gerer && x.statut === "demande" && <EtatBouton id={x.id} statut="annule" libelle="Refuser" nom={x.titre} />}
                  {gerer && x.statut === "a_faire" && <EtatBouton id={x.id} statut="en_cours" libelle="Démarrer" nom={x.titre} />}
                  {gerer && (x.statut === "a_faire" || x.statut === "en_cours") && <EtatBouton id={x.id} statut="termine" libelle="Marquer terminée" nom={x.titre} />}
                </div>
              </li>
            ))}
          </ul>
        )}
        {totalTermine > 0 && <p className="mt-5 text-[15px] text-zinc">Coût des interventions terminées : <strong className="text-encre">{euros(totalTermine)}</strong>. Pour la déclaration de revenus, enregistrez-les aussi dans les <Link href="/depenses" className="font-semibold text-email underline-offset-4 hover:underline">dépenses</Link>.</p>}
      </Partie>
    </div>
  );
}

function EtatBouton({ id, statut, libelle, nom }: { id: string; statut: string; libelle: string; nom: string }) {
  return (
    <form action={changerEtatIntervention}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="statut" value={statut} />
      <button className="min-h-11 rounded-full border border-filet px-4 text-[15px] font-semibold text-email hover:bg-email-pale">{libelle}<span className="sr-only"> : {nom}</span></button>
    </form>
  );
}
