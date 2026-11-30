// Une location « en cours » : une seule définition, partagée par tous les écrans.
// Même règle que la fonction SQL private.bail_en_cours (migration 20261127000075) :
// statut « actif » ET date de sortie vide ou pas encore passée. Un bail qui se termine aujourd'hui est encore en cours
// jusqu'à ce soir (terminer_bail ne le passe en « terminé » que si la date de fin est strictement passée).

type BailDate = { statut: string; date_fin: string | null };

/** `aujourdhui` : date « AAAA-MM-JJ » (fuseau Europe/Paris, voir aujourdhuiParis). */
export const estEnCours = (b: BailDate, aujourdhui: string): boolean =>
  b.statut === "actif" && (b.date_fin === null || b.date_fin >= aujourdhui);

/** Sépare des locations (ou baux) entre celles qui sont en cours et les autres (terminées, ou dont la sortie est passée). */
export function repartirEnCours<T extends BailDate>(baux: T[], aujourdhui: string): { enCours: T[]; terminees: T[] } {
  const enCours: T[] = [], terminees: T[] = [];
  for (const b of baux) (estEnCours(b, aujourdhui) ? enCours : terminees).push(b);
  return { enCours, terminees };
}

/** Filtre PostgREST équivalent, à greffer sur une requête `baux` : `requete.eq("statut", "actif").or(filtreSortieNonPassee(ajd))`. */
export const filtreSortieNonPassee = (aujourdhui: string) => `date_fin.is.null,date_fin.gte.${aujourdhui}`;
