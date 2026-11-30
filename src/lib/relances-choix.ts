// Quelles relances automatiques faut-il renvoyer ? Fonction pure, sans accès à la base : testée seule.

export type RelanceEnregistree = { id: string; bail_id: string; organisation_id: string; niveau: number; created_at: string };
export type TraceEnvoi = { reference_id: string; statut: string };

/** Nombre d'envois ratés au-delà duquel on renonce (le premier essai compte). */
export const ESSAIS_MAX = 3;

/**
 * À reprendre : une relance dont aucun e-mail n'est parti, qui a moins de `ESSAIS_MAX` échecs, et dont le loyer est encore impayé.
 * Une relance déjà envoyée n'est jamais reprise (pas de doublon) ; une relance sans aucune trace (ni envoi, ni échec) l'est :
 * c'est celle dont le passage s'est arrêté entre l'enregistrement et l'envoi.
 */
export function choisirReprises(relances: RelanceEnregistree[], traces: TraceEnvoi[], bauxEnRetard: Set<string>): { relance_id: string; bail_id: string; organisation_id: string }[] {
  const envoyees = new Set(traces.filter((t) => t.statut === "envoye").map((t) => t.reference_id));
  const echecs = new Map<string, number>();
  for (const t of traces) if (t.statut === "echec") echecs.set(t.reference_id, (echecs.get(t.reference_id) ?? 0) + 1);
  return relances
    .filter((r) => !envoyees.has(r.id) && (echecs.get(r.id) ?? 0) < ESSAIS_MAX && bauxEnRetard.has(r.bail_id))
    .map((r) => ({ relance_id: r.id, bail_id: r.bail_id, organisation_id: r.organisation_id }));
}
