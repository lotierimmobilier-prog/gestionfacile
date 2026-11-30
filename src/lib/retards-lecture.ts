// Lecture des retards de loyer d'un compte (hors données d'exemple), regroupés par location.
// Les retards viennent de la vue echeances_etat (colonne en_retard) : aucun recalcul ici.
import { lireEcheances, nomLocataires, type Location } from "./locations";
import { regrouperRetards, type Retard } from "./retards";
import { getSoldesLocations } from "./solde-location";
import { supabaseServeur } from "./supabase/serveur";

type MandatLu = { id: string; numero: number; proprietaires: { civilite: string | null; prenom: string; nom: string } | null };
export type Proprietaire = { id: string; nom: string };

/** Propriétaire (mandant) de chaque logement : seulement sur un compte d'agence, où les logements sont gérés pour des propriétaires. */
async function proprietairesParLot(organisationId: string): Promise<Map<string, Proprietaire>> {
  const supabase = await supabaseServeur();
  const [{ data: lots }, { data: mandats }] = await Promise.all([
    supabase.from("lots").select("id, mandat_id").eq("organisation_id", organisationId).not("mandat_id", "is", null),
    supabase.from("mandats").select("id, numero, proprietaires(civilite, prenom, nom)").eq("organisation_id", organisationId),
  ]);
  const parMandat = new Map(((mandats ?? []) as unknown as MandatLu[]).map((m) => [m.id,
    { id: m.id, nom: m.proprietaires ? [m.proprietaires.civilite, m.proprietaires.prenom, m.proprietaires.nom].filter(Boolean).join(" ") : `Mandat n° ${m.numero}` }]));
  const resultat = new Map<string, Proprietaire>();
  for (const l of (lots ?? []) as { id: string; mandat_id: string }[]) {
    const p = parMandat.get(l.mandat_id);
    if (p) resultat.set(l.id, p);
  }
  return resultat;
}

/** `agence` : joindre le propriétaire de chaque logement (compte d'agence). */
export async function lireRetards(organisationId: string, locations: Location[], agence: boolean): Promise<Retard[]> {
  const enRetard = (await lireEcheances(organisationId)).filter((e) => e.en_retard);
  const proprietaires = agence && enRetard.length ? await proprietairesParLot(organisationId) : new Map<string, Proprietaire>();
  const retards = regrouperRetards(
    locations.filter((l) => !l.est_demo).map((l) => ({ id: l.id, locataire: nomLocataires(l), logement: l.lot.designation, proprietaire: proprietaires.get(l.lot_id) ?? null })),
    enRetard,
  );
  // Le montant est le « en retard (échu) » du solde de la location : le même chiffre que la liste des locations et la fiche.
  if (!retards.length) return retards;
  const soldes = await getSoldesLocations(await supabaseServeur(), organisationId);
  return retards.map((r) => ({ ...r, resteCents: soldes.get(r.bailId)?.enRetardCents ?? r.resteCents }));
}
