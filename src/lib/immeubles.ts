// Immeubles : regroupement de logements, avec des totaux calculés sur des entiers (centimes).
export type Immeuble = { id: string; nom: string; adresse: string | null; code_postal: string | null; ville: string | null; notes: string | null };
export type LotImmeuble = { id: string; designation: string; immeuble_id: string | null };
export type BailActif = { lot_id: string; loyer_cents: number; charges_cents: number };

export type SyntheseImmeuble = {
  logements: number; loues: number; vacants: number;
  /** Loyers mensuels hors charges des logements loués. */
  loyersCents: number; chargesCents: number;
  /** Part des logements loués, en pourcent entier ; null s'il n'y a aucun logement. */
  occupationPct: number | null;
};

/** Ce qu'un immeuble rapporte aujourd'hui : combien de logements, combien loués, combien de loyers par mois. */
export function syntheseImmeuble(lots: LotImmeuble[], baux: BailActif[], immeubleId: string): SyntheseImmeuble {
  const siens = lots.filter((l) => l.immeuble_id === immeubleId);
  const ids = new Set(siens.map((l) => l.id));
  // Un logement n'a qu'un bail actif à la fois ; en cas de doublon accidentel, il n'est compté loué qu'une fois, avec le loyer le plus élevé.
  const parLot = new Map<string, BailActif>();
  for (const b of baux) if (ids.has(b.lot_id) && (parLot.get(b.lot_id)?.loyer_cents ?? -1) < b.loyer_cents) parLot.set(b.lot_id, b);
  const loues = parLot.size;
  let loyers = 0, charges = 0;
  for (const b of parLot.values()) { loyers += b.loyer_cents; charges += b.charges_cents; }
  return {
    logements: siens.length, loues, vacants: siens.length - loues, loyersCents: loyers, chargesCents: charges,
    occupationPct: siens.length === 0 ? null : Math.round((loues * 100) / siens.length),
  };
}
