// Lecture du bilan annuel et des dépenses d'un compte, avec les dépenses saisies pour « Tous » réparties entre les logements en gestion
// (fonctions SQL de la migration 20261127000064). Tant que cette migration n'est pas appliquée, on retombe sur les fonctions d'origine :
// l'écran fonctionne comme avant, sans répartition.
import type { Bilan } from "./fiscal";
import type { DepenseDatee } from "./rentabilite";
import type { supabaseServeur } from "./supabase/serveur";

type Client = Awaited<ReturnType<typeof supabaseServeur>>;

export async function lireBilan(supabase: Client, organisationId: string, annee: number): Promise<{ bilan: Bilan | null; erreur: boolean }> {
  const complet = await supabase.rpc("bilan_annuel_complet", { p_org: organisationId, p_annee: annee });
  if (!complet.error) return { bilan: (complet.data ?? null) as Bilan | null, erreur: false };
  const origine = await supabase.rpc("bilan_annuel", { p_org: organisationId, p_annee: annee });
  return { bilan: (origine.data ?? null) as Bilan | null, erreur: Boolean(origine.error) };
}

/** Les dépenses non annulées d'une période, chacune rattachée à un logement ; les dépenses « Tous » sont déjà réparties. */
export async function lireDepensesReparties(supabase: Client, organisationId: string, debut: string, fin: string): Promise<DepenseDatee[]> {
  const reparties = await supabase.rpc("depenses_reparties", { p_org: organisationId, p_debut: debut, p_fin: fin });
  if (!reparties.error) return ((reparties.data ?? []) as { lot_id: string | null; date_paiement: string; categorie: string; montant_cents: number }[]).map((d) => ({ ...d, montant_cents: Number(d.montant_cents) }));
  const brutes = await supabase.from("depenses").select("date_paiement, montant_cents, lot_id, categorie").eq("organisation_id", organisationId).is("annulee_le", null).gte("date_paiement", debut).lte("date_paiement", fin);
  return (brutes.data ?? []) as DepenseDatee[];
}
