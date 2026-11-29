import "server-only";
import { lireLocations, nomLocataires } from "./locations";
import type { CandidatBail } from "./releve";
import { supabaseServeur } from "./supabase/serveur";

export type LigneEnBase = {
  id: string; releve_id: string; date_operation: string; libelle: string; montant_cents: number;
  statut: "a_traiter" | "rapproche" | "ignore"; bail_id: string | null; traite_le: string | null;
};

/** Les locations en cours, avec ce qu'il faut pour reconnaître un virement : nom du locataire, mensualité, solde dû. */
export async function lireCandidats(organisationId: string): Promise<CandidatBail[]> {
  const supabase = await supabaseServeur();
  const [locations, { data: soldes }] = await Promise.all([
    lireLocations(organisationId), supabase.from("baux_soldes").select("bail_id, solde_cents").eq("organisation_id", organisationId),
  ]);
  const solde = new Map((soldes ?? []).map((s) => [s.bail_id as string, Number(s.solde_cents)]));
  return locations.filter((l) => l.statut === "actif" && !l.est_demo).map((l) => ({
    bailId: l.id, designation: l.lot.designation, locataires: nomLocataires(l), mensualiteCents: l.loyer_cents + l.charges_cents, soldeCents: solde.get(l.id) ?? 0,
  }));
}
