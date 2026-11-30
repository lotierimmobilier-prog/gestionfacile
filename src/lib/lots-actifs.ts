// Un logement « actif » est un logement en gestion : vacant ou loué. Un logement vendu ou sorti de gestion n'est plus proposé dans les menus de saisie
// (nouvelle dépense, rentabilité…), mais son historique reste dans les rapports des années concernées. Même définition que la répartition SQL
// des dépenses « Tous » (migration 20261127000064).
import type { StatutLot } from "./types";

export const STATUTS_ACTIFS: readonly StatutLot[] = ["vacant", "loue"];

export const estActif = (statut: string) => (STATUTS_ACTIFS as readonly string[]).includes(statut);

/** Les logements à proposer dans un menu de saisie. `aGarder` : un logement déjà choisi (par exemple dans l'adresse de la page) reste affiché même s'il est sorti de gestion. */
export function lotsASaisir<T extends { id: string; statut: string }>(lots: T[], aGarder?: string | null): T[] {
  return lots.filter((l) => estActif(l.statut) || l.id === aGarder);
}
