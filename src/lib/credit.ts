// Crédit immobilier : mensualité et tableau d'amortissement. Calcul en centimes entiers ; le taux est en points de base (350 = 3,50 % par an).
// Convention : taux proportionnel mensuel (taux annuel ÷ 12), mensualité constante hors assurance. Chaque mois : intérêts = capital restant dû × taux mensuel
// (arrondi au centime), capital remboursé = mensualité − intérêts. Le dernier mois solde exactement ce qui reste : l'écart d'arrondi s'y absorbe.
// C'est une simulation indicative : le tableau de la banque fait foi (frais de dossier, différé, taux révisable, modulation ne sont pas modélisés).

export type Credit = { capitalCents: number; tauxBp: number; dureeMois: number; dateDebut: string; assuranceMensuelleCents: number };
export type LigneAmortissement = {
  rang: number; mois: string; mensualiteCents: number; interetsCents: number; capitalCents: number; assuranceCents: number; totalCents: number; restantDuCents: number;
};

/** Mensualité hors assurance, en centimes. */
export function mensualiteCents(capitalCents: number, tauxBp: number, dureeMois: number): number {
  if (dureeMois <= 0 || capitalCents <= 0) return 0;
  if (tauxBp <= 0) return Math.round(capitalCents / dureeMois);
  const r = tauxBp / 10000 / 12;
  return Math.round((capitalCents * r) / (1 - (1 + r) ** -dureeMois));
}

/** « 2026-07-01 » décalé de n mois → « 2026-08 » (mois de l'échéance). */
export function moisDeLEcheance(dateDebut: string, n: number): string {
  const [a, m] = dateDebut.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export function amortissement(c: Credit): LigneAmortissement[] {
  const base = mensualiteCents(c.capitalCents, c.tauxBp, c.dureeMois);
  const r = c.tauxBp / 10000 / 12;
  const lignes: LigneAmortissement[] = [];
  let restant = c.capitalCents;
  for (let k = 1; k <= c.dureeMois; k++) {
    const interets = Math.round(restant * r);
    const dernier = k === c.dureeMois;
    const capital = dernier ? restant : Math.min(restant, base - interets);
    const mensualite = capital + interets;
    restant -= capital;
    lignes.push({ rang: k, mois: moisDeLEcheance(c.dateDebut, k - 1), mensualiteCents: mensualite, interetsCents: interets, capitalCents: capital, assuranceCents: c.assuranceMensuelleCents, totalCents: mensualite + c.assuranceMensuelleCents, restantDuCents: restant });
  }
  return lignes;
}

/** Ce qu'il reste à rembourser à la fin du mois donné (« 2026-11 »), 0 si le crédit est soldé, le capital si le crédit n'a pas commencé. */
export function restantDuAu(lignes: LigneAmortissement[], mois: string, capitalCents: number): number {
  const passees = lignes.filter((l) => l.mois <= mois);
  return passees.length === 0 ? capitalCents : passees[passees.length - 1].restantDuCents;
}

export function totauxCredit(lignes: LigneAmortissement[]) {
  return lignes.reduce((t, l) => ({ interetsCents: t.interetsCents + l.interetsCents, assuranceCents: t.assuranceCents + l.assuranceCents, totalCents: t.totalCents + l.totalCents }), { interetsCents: 0, assuranceCents: 0, totalCents: 0 });
}

/** Ce que le crédit coûte dans l'année civile : intérêts et assurance de l'emprunteur, d'après le tableau d'amortissement (0 si le crédit ne court pas cette année-là). */
export function creditDeLAnnee(c: Credit, annee: number): { interetsCents: number; assuranceCents: number } {
  return amortissement(c).filter((l) => l.mois.startsWith(`${annee}-`))
    .reduce((t, l) => ({ interetsCents: t.interetsCents + l.interetsCents, assuranceCents: t.assuranceCents + l.assuranceCents }), { interetsCents: 0, assuranceCents: 0 });
}
