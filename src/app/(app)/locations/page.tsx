import Link from "next/link";
import { Formulaire } from "@/components/formulaires";
import { adresseDe } from "@/components/logements";
import { Champ, Etat, Partie, PartieRepliee, Plaque, classeSaisie, numeroDePlaque } from "@/components/ui";
import { estEnCours, repartirEnCours } from "@/lib/bail-en-cours";
import { creerLocation } from "@/lib/actions-locations";
import { euros } from "@/lib/argent";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { LIBELLE_BAIL, lireLocations, nomLocataires } from "@/lib/locations";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Lot } from "@/lib/types";

export const metadata = { title: "Locations" };

export default async function Locations() {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const [locations, { data: lotsData }, { data: soldesData }] = await Promise.all([
    lireLocations(c.organisation.id),
    supabase.from("lots").select("*").eq("organisation_id", c.organisation.id).order("created_at"),
    supabase.from("baux_soldes").select("bail_id, solde_cents").eq("organisation_id", c.organisation.id),
  ]);
  const soldes = new Map((soldesData ?? []).map((s) => [s.bail_id as string, s.solde_cents as number]));
  // « En cours » : bail actif dont la sortie n'est pas passée. Les baux terminés ne sont plus mêlés à la liste : ils vont sous « Locations terminées ».
  const { enCours: enCoursListe, terminees } = repartirEnCours(locations, aujourdhuiParis());
  // Un logement n'est proposé à la location que s'il n'a aucun bail actif : c'est le contrôle de creer_location (statut « actif »).
  const actifs = new Set(locations.filter((l) => l.statut === "actif").map((l) => l.lot_id));
  const libres = ((lotsData ?? []) as Lot[]).filter((l) => !l.est_demo && !actifs.has(l.id) && (l.statut === "vacant" || l.statut === "loue"));
  const enCours = enCoursListe.length;

  const ligne = (l: (typeof locations)[number]) => {
    const solde = soldes.get(l.id) ?? 0;
    return (
      <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4 first:pt-0 last:pb-0">
        <Plaque numero={numeroDePlaque(l.lot.adresse, locations.indexOf(l) + 1)} />
        <div className="min-w-0 flex-1 basis-56">
          <h3 className="text-[17px] font-semibold leading-snug">
            <Link href={`/locations/${l.id}`} className="underline-offset-4 hover:text-email hover:underline">{nomLocataires(l)}</Link>
          </h3>
          <p className="truncate text-[15px] text-zinc">{l.lot.designation}, {LIBELLE_BAIL[l.type].toLowerCase()} depuis le {dateLongue(l.date_debut)}{l.date_fin ? `, jusqu'au ${dateLongue(l.date_fin)}` : ""}</p>
        </div>
        <p className="chiffres text-right text-[15px]">
          <span className="block font-semibold">{euros(l.loyer_cents + l.charges_cents)} par mois</span>
          <span className={solde > 100 ? "font-semibold text-tampon" : "text-zinc"}>
            {solde > 100 ? `${euros(solde)} à recevoir` : solde < 0 ? `${euros(-solde)} d'avance` : "À jour"}
          </span>
        </p>
        {l.est_demo && <Etat ton="marque">Exemple</Etat>}
        {!estEnCours(l, aujourdhuiParis()) && <Etat>Terminée</Etat>}
      </li>
    );
  };

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Locations</h1>
        <p className="mt-2 text-lg text-zinc">
          {locations.length === 0 ? "Aucune location pour l'instant." : enCours === 0 ? "Aucune location en cours." : `${enCours} location${enCours > 1 ? "s" : ""} en cours.`}{" "}
          <Link href="/departs" className="font-semibold text-email underline-offset-4 hover:underline">Voir les départs</Link>
        </p>
      </header>

      {locations.length > 0 && (
        <Partie titre="Vos locations">
          {enCoursListe.length === 0 ? <p className="text-zinc">Aucune location en cours.</p> : <ul className="divide-y divide-filet">{enCoursListe.map(ligne)}</ul>}
        </Partie>
      )}

      {terminees.length > 0 && (
        <PartieRepliee titre="Locations terminées" id="terminees" resume={<Etat>{terminees.length}</Etat>}>
          <ul className="divide-y divide-filet">{terminees.map(ligne)}</ul>
        </PartieRepliee>
      )}

      {peutGerer(c.role) && (
        <Partie titre="Ajouter une location" id="ajouter">
          {libres.length === 0 ? (
            <p className="max-w-xl text-zinc">
              Tous vos logements sont déjà loués ou vous n'en avez pas encore.{" "}
              <Link href="/biens#ajouter" className="font-semibold text-email underline-offset-4 hover:underline">Ajouter un logement</Link>
            </p>
          ) : (
            <Formulaire action={creerLocation} envoyer="Créer la location" className="max-w-2xl space-y-7">
              <fieldset className="space-y-4">
                <legend className="text-xl font-bold">Le logement</legend>
                <Champ libelle="Logement loué">
                  <select name="lot" className={classeSaisie} defaultValue={libres.length === 1 ? libres[0].id : ""}>
                    {libres.length > 1 && <option value="" disabled>Choisir…</option>}
                    {libres.map((l) => <option key={l.id} value={l.id}>{l.designation}{adresseDe(l) ? `, ${adresseDe(l)}` : ""}</option>)}
                  </select>
                </Champ>
                <Champ libelle="Type de bail" aide="Il fixe les règles appliquées, dont le plafond du dépôt de garantie : 1 mois de loyer hors charges en location vide, 2 mois en meublé, aucun dépôt en bail mobilité.">
                  <select name="type" className={classeSaisie} defaultValue="vide">
                    {Object.entries(LIBELLE_BAIL).map(([v, lib]) => <option key={v} value={v}>{lib}</option>)}
                  </select>
                </Champ>
              </fieldset>
              <fieldset className="space-y-4">
                <legend className="text-xl font-bold">Le locataire</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Champ libelle="Prénom du locataire"><input name="prenom" className={classeSaisie} /></Champ>
                  <Champ libelle="Nom du locataire"><input name="nom" required className={classeSaisie} /></Champ>
                </div>
                <Champ libelle="Adresse e-mail du locataire" aide="Facultative. Elle servira à lui envoyer ses avis d'échéance et ses quittances.">
                  <input name="email" type="email" className={classeSaisie} />
                </Champ>
              </fieldset>
              <fieldset className="space-y-4">
                <legend className="text-xl font-bold">Le loyer</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Champ libelle="Date d'entrée" aide="Si le locataire entre en cours de mois, le premier loyer est calculé au prorata des jours.">
                    <input name="date_debut" type="date" required defaultValue={aujourdhuiParis()} className={classeSaisie} />
                  </Champ>
                  <Champ libelle="Jour d'échéance" aide="Le jour du mois où le loyer est dû, entre 1 et 28.">
                    <input name="jour_echeance" type="number" min={1} max={28} defaultValue={1} className={classeSaisie} />
                  </Champ>
                  <Champ libelle="Loyer mensuel hors charges (€)"><input name="loyer" inputMode="decimal" required placeholder="600" className={classeSaisie} /></Champ>
                  <Champ libelle="Charges mensuelles (€)" aide="Provision régularisée chaque année, ou forfait fixe selon votre bail.">
                    <input name="charges" inputMode="decimal" placeholder="50" className={classeSaisie} />
                  </Champ>
                  <Champ libelle="Les charges sont">
                    <select name="mode_charges" className={classeSaisie} defaultValue="provision">
                      <option value="provision">Une provision, régularisée chaque année</option>
                      <option value="forfait">Un forfait, sans régularisation</option>
                    </select>
                  </Champ>
                  <Champ libelle="Dépôt de garantie (€)" aide="Le montant versé à l'entrée. Quittancio refuse un montant supérieur au plafond légal de votre type de bail.">
                    <input name="depot" inputMode="decimal" placeholder="600" className={classeSaisie} />
                  </Champ>
                </div>
              </fieldset>
            </Formulaire>
          )}
        </Partie>
      )}
    </div>
  );
}
