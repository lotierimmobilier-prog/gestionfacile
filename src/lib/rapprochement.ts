import "server-only";
import { aujourdhuiParis } from "./dates";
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
  const [locations, { data: soldes }, { data: dues }] = await Promise.all([
    lireLocations(organisationId), supabase.from("baux_soldes").select("bail_id, solde_cents").eq("organisation_id", organisationId),
    // Ce qui reste dû sur les loyers échus ou en cours : un virement de reliquat ou de solde du mois s'y reconnaît.
    supabase.from("echeances_etat").select("bail_id, reste_cents").eq("organisation_id", organisationId).eq("nature", "loyer").gt("reste_cents", 100).lte("periode_debut", aujourdhuiParis()).limit(2000),
  ]);
  const solde = new Map((soldes ?? []).map((s) => [s.bail_id as string, Number(s.solde_cents)]));
  const restes = new Map<string, number[]>();
  for (const e of dues ?? []) restes.set(e.bail_id as string, [...(restes.get(e.bail_id as string) ?? []), Number(e.reste_cents)]);
  return locations.filter((l) => l.statut === "actif" && !l.est_demo).map((l) => ({
    bailId: l.id, designation: l.lot.designation, locataires: nomLocataires(l), mensualiteCents: l.loyer_cents + l.charges_cents, soldeCents: solde.get(l.id) ?? 0,
    aideCents: l.aide_cents ?? 0, aideOrganisme: l.aide_organisme ?? null, restesCents: restes.get(l.id) ?? [],
  }));
}
