// Les crédits du compte rapportés à une année : intérêts et assurance de l'emprunteur de chaque logement, d'après son tableau d'amortissement.
// Sert à la ligne 250 de la déclaration 2044 (écran Rapports et PDF du récapitulatif).
import { creditDeLAnnee } from "./credit";
import type { CreditsAnnee } from "./fiscal";
import type { supabaseServeur } from "./supabase/serveur";

type Client = Awaited<ReturnType<typeof supabaseServeur>>;

export async function creditsDeLAnnee(supabase: Client, organisationId: string, annee: number): Promise<CreditsAnnee> {
  const { data } = await supabase.from("credits_immobiliers").select("lot_id, capital_cents, taux_bp, duree_mois, date_debut, assurance_mensuelle_cents").eq("organisation_id", organisationId);
  const sortie: CreditsAnnee = {};
  for (const k of (data ?? []) as { lot_id: string; capital_cents: number; taux_bp: number; duree_mois: number; date_debut: string; assurance_mensuelle_cents: number }[]) {
    sortie[k.lot_id] = creditDeLAnnee({ capitalCents: k.capital_cents, tauxBp: k.taux_bp, dureeMois: k.duree_mois, dateDebut: k.date_debut, assuranceMensuelleCents: k.assurance_mensuelle_cents }, annee);
  }
  return sortie;
}
