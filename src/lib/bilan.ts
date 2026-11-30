// Lecture du bilan annuel et des dépenses d'un compte, avec les dépenses saisies pour « Tous » réparties entre les logements en gestion
// (fonctions SQL de la migration 20261127000064) — sauf en compte agence, où la répartition ne se fait jamais entre propriétaires (migration 72).
// Tant que ces migrations ne sont pas appliquées, on retombe sur les fonctions d'origine : l'écran fonctionne comme avant.
import type { Bilan } from "./fiscal";
import type { RapportAgence } from "./rapports-agence";
import type { DepenseDatee } from "./rentabilite";
import type { supabaseServeur } from "./supabase/serveur";

type Client = Awaited<ReturnType<typeof supabaseServeur>>;

/**
 * Le bilan d'une année. Compte agence : `bilan_annuel_agence`, pour un mandat donné ou pour toute l'agence, sans jamais répartir une dépense
 * entre propriétaires. Comptes hors agence : la même fonction rend le bilan complet, rien de plus.
 */
export async function lireBilan(supabase: Client, organisationId: string, annee: number, mandatId?: string | null): Promise<{ bilan: Bilan | null; erreur: boolean }> {
  const agence = await supabase.rpc("bilan_annuel_agence", { p_org: organisationId, p_annee: annee, p_mandat: mandatId ?? null });
  if (!agence.error) return { bilan: (agence.data ?? null) as Bilan | null, erreur: false };
  // Un mandat inconnu est une erreur voulue (GF355) : on ne retombe pas sur un bilan qui mélangerait les propriétaires.
  if (mandatId) return { bilan: null, erreur: true };
  const complet = await supabase.rpc("bilan_annuel_complet", { p_org: organisationId, p_annee: annee });
  if (!complet.error) return { bilan: (complet.data ?? null) as Bilan | null, erreur: false };
  const origine = await supabase.rpc("bilan_annuel", { p_org: organisationId, p_annee: annee });
  return { bilan: (origine.data ?? null) as Bilan | null, erreur: Boolean(origine.error) };
}

/** La vue globale d'un compte agence : par mandat, loyers encaissés pour compte de tiers, dépenses du propriétaire, honoraires HT et TVA des CRG validés. Nul si indisponible. */
export async function lireRapportAgence(supabase: Client, organisationId: string, annee: number): Promise<RapportAgence | null> {
  const { data, error } = await supabase.rpc("rapport_agence", { p_org: organisationId, p_annee: annee });
  return error ? null : ((data ?? null) as RapportAgence | null);
}

/** Les dépenses non annulées d'une période, chacune rattachée à un logement ; les dépenses « Tous » sont déjà réparties. */
export async function lireDepensesReparties(supabase: Client, organisationId: string, debut: string, fin: string): Promise<DepenseDatee[]> {
  const reparties = await supabase.rpc("depenses_reparties", { p_org: organisationId, p_debut: debut, p_fin: fin });
  if (!reparties.error) return ((reparties.data ?? []) as { lot_id: string | null; date_paiement: string; categorie: string; montant_cents: number }[]).map((d) => ({ ...d, montant_cents: Number(d.montant_cents) }));
  const brutes = await supabase.from("depenses").select("date_paiement, montant_cents, lot_id, categorie").eq("organisation_id", organisationId).is("annulee_le", null).gte("date_paiement", debut).lte("date_paiement", fin);
  return (brutes.data ?? []) as DepenseDatee[];
}
