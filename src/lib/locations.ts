// Lecture des locations pour les écrans : baux, logement, locataires, état des échéances.
import { supabaseServeur } from "./supabase/serveur";
import type { Bail, EcheanceEtat, Locataire, Lot, TypeBail } from "./types";

export const LIBELLE_BAIL: Record<TypeBail, string> = {
  vide: "Location vide", meuble: "Location meublée", mobilite: "Bail mobilité", etudiant: "Bail étudiant",
  garage: "Garage ou parking", commercial: "Bail commercial", professionnel: "Bail professionnel",
};

export type Location = Bail & { lot: Pick<Lot, "id" | "designation" | "adresse" | "code_postal" | "ville">; locataires: Locataire[] };

export const nomLocataires = (l: Pick<Location, "locataires">) =>
  l.locataires.map((p) => [p.prenom, p.nom].filter(Boolean).join(" ")).join(" et ") || "Locataire";

type Ligne = Bail & { lots: Location["lot"]; bail_parties: { quote_part_bp: number | null; locataires: Locataire }[] };
const SELECTION = "*, lots(id, designation, adresse, code_postal, ville), bail_parties(quote_part_bp, locataires(*))";
const versLocation = ({ lots, bail_parties, ...bail }: Ligne): Location =>
  ({ ...bail, lot: lots, locataires: bail_parties.map((p) => ({ ...p.locataires, quote_part_bp: p.quote_part_bp })) });

/** Toutes les locations du compte. Les échéances manquantes sont générées au passage. */
export async function lireLocations(organisationId: string): Promise<Location[]> {
  const supabase = await supabaseServeur();
  await supabase.rpc("generer_echeances", { p_org: organisationId });
  const { data } = await supabase.from("baux").select(SELECTION).eq("organisation_id", organisationId).order("date_debut");
  return ((data ?? []) as unknown as Ligne[]).map(versLocation);
}

export async function lireLocation(id: string): Promise<Location | null> {
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("baux").select(SELECTION).eq("id", id).maybeSingle();
  return data ? versLocation(data as unknown as Ligne) : null;
}

export async function lireEcheances(organisationId: string, depuis?: string): Promise<EcheanceEtat[]> {
  const supabase = await supabaseServeur();
  let requete = supabase.from("echeances_etat").select("*").eq("organisation_id", organisationId).order("periode_debut");
  if (depuis) requete = requete.gte("periode_debut", depuis);
  const { data } = await requete;
  return (data ?? []) as EcheanceEtat[];
}

/** Les loyers seuls, sans les échéances de régularisation des charges. */
export async function lireLoyers(organisationId: string, depuis?: string): Promise<EcheanceEtat[]> {
  return (await lireEcheances(organisationId, depuis)).filter((e) => e.nature === "loyer");
}
