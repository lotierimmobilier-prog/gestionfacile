// Colocation : répartition du loyer entre colocataires. Tout se calcule sur des entiers : parts en dix-millièmes (10 000 = 100 %), montants en centimes.

export type Part = { id: string; bp: number };

/**
 * Partage un montant selon les parts, au centime près : la somme des montants rendus est TOUJOURS le montant de départ. Chacun reçoit sa part arrondie
 * vers le bas ; les centimes restants vont, un à un, à ceux dont le reste est le plus fort (à égalité, dans l'ordre donné).
 */
export function repartirMontant(totalCents: number, parts: Part[]): Map<string, number> {
  const somme = parts.reduce((s, p) => s + p.bp, 0);
  if (!Number.isInteger(totalCents) || totalCents < 0 || parts.length === 0 || somme !== 10000 || parts.some((p) => !Number.isInteger(p.bp) || p.bp < 1)) {
    throw new Error("Répartition invalide : les parts doivent totaliser 100 %.");
  }
  const bruts = parts.map((p, i) => ({ id: p.id, i, base: Math.floor((totalCents * p.bp) / 10000), reste: (totalCents * p.bp) % 10000 }));
  let manque = totalCents - bruts.reduce((s, b) => s + b.base, 0);
  for (const b of [...bruts].sort((a, c) => c.reste - a.reste || a.i - c.i)) {
    if (manque <= 0) break;
    b.base += 1; manque -= 1;
  }
  return new Map(bruts.map((b) => [b.id, b.base]));
}

/** Parts égales entre n personnes, en dix-millièmes, totalisant 10 000 (les premiers prennent le reste : 3 personnes donnent 3 334, 3 333 et 3 333). */
export function partsEgales(n: number): number[] {
  if (!Number.isInteger(n) || n < 1) throw new Error("Il faut au moins une personne.");
  const base = Math.floor(10000 / n), reste = 10000 - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < reste ? 1 : 0));
}

/** « 33,33 » ou « 40 % » devient 3 333 ou 4 000 ; null si la saisie n'est pas un pourcentage entre 0,01 et 100 avec deux décimales au plus. */
export function pourcentVersBp(saisie: string): number | null {
  const net = saisie.replace(/[\s  %]/g, "").replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(net)) return null;
  const [entier, decimales = ""] = net.split(".");
  const bp = Number(entier) * 100 + Number(decimales.padEnd(2, "0"));
  return bp >= 1 && bp <= 10000 ? bp : null;
}

/** 4 000 devient « 40 % » ; 3 333 devient « 33,33 % ». */
export const bpVersPourcent = (bp: number) => `${(bp / 100).toFixed(2).replace(/\.?0+$/, "").replace(".", ",")} %`;

/** Les parts d'un bail, ou null si la colocation est solidaire (aucune part, ou parts incomplètes). */
export function partsDuBail(locataires: { id: string; quote_part_bp?: number | null }[]): Part[] | null {
  if (locataires.length < 2 || locataires.some((l) => !l.quote_part_bp)) return null;
  const parts = locataires.map((l) => ({ id: l.id, bp: l.quote_part_bp as number }));
  return parts.reduce((s, p) => s + p.bp, 0) === 10000 ? parts : null;
}

export type MontantsPart = { loyerCents: number; chargesCents: number };

/**
 * Loyer et charges revenant à chaque colocataire. Les deux montants sont partagés séparément, chacun au centime près : les parts
 * ajoutées redonnent exactement le loyer et exactement les charges. Null si la colocation est solidaire (chacun répond du tout).
 */
export function montantsParLocataire(loyerCents: number, chargesCents: number, locataires: { id: string; quote_part_bp?: number | null }[]): Map<string, MontantsPart> | null {
  const parts = partsDuBail(locataires);
  if (!parts) return null;
  const loyers = repartirMontant(loyerCents, parts), charges = repartirMontant(chargesCents, parts);
  return new Map(parts.map((p) => [p.id, { loyerCents: loyers.get(p.id)!, chargesCents: charges.get(p.id)! }]));
}
