// Rentabilité d'un logement sur une année : les loyers encaissés (hors charges) et les dépenses à la charge du propriétaire, rapportés au prix d'achat.
// Le prix d'achat s'entend frais compris (notaire, agence) : c'est ce que le bien a réellement coûté. Pas un conseil financier : un indicateur.

export type Rentabilite = {
  /** Loyers de l'année ÷ prix d'achat, en dixièmes de pour cent (45 = 4,5 %). */
  bruteDixiemes: number;
  /** (Loyers − dépenses du propriétaire) ÷ prix d'achat, en dixièmes de pour cent ; peut être négatif. */
  netteDixiemes: number;
};

/** Null s'il n'y a pas de prix d'achat : on ne devine rien. Calcul sur des entiers (centimes), un seul arrondi à la fin. */
export function calculerRentabilite(d: { prixAchatCents: number | null; loyersCents: number; depensesProprietaireCents: number }): Rentabilite | null {
  if (!d.prixAchatCents || d.prixAchatCents <= 0) return null;
  return {
    bruteDixiemes: Math.round((d.loyersCents * 1000) / d.prixAchatCents),
    netteDixiemes: Math.round(((d.loyersCents - d.depensesProprietaireCents) * 1000) / d.prixAchatCents),
  };
}

/** « 4,5 % » à partir de dixièmes de pour cent. */
export const pourcentLisible = (dixiemes: number) => `${(dixiemes / 10).toFixed(1).replace(".", ",").replace("-", "−")} %`;
