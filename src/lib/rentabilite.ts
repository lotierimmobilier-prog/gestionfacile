// Rentabilité d'un logement sur une année : les loyers encaissés (hors charges) et les dépenses à la charge du propriétaire, rapportés au prix d'achat.
// Le prix d'achat s'entend frais compris (notaire, agence) : c'est ce que le bien a réellement coûté. Pas un conseil financier : un indicateur.

/** Le bail d'un logement dans l'année : de quoi dire sur combien de temps le logement a été loué, et ce que donnerait une année complète. */
export type BailRentabilite = { date_debut: string; date_fin: string | null; loyer_cents: number };

export type Rentabilite = {
  /** Loyers de l'année ÷ prix d'achat, en dixièmes de pour cent (45 = 4,5 %). */
  bruteDixiemes: number;
  /** (Loyers − dépenses du propriétaire) ÷ prix d'achat, en dixièmes de pour cent ; peut être négatif. */
  netteDixiemes: number;
  /** Jours de location dans l'année (jusqu'à aujourd'hui) ; absent si les baux ne sont pas connus. */
  joursLoues?: number;
  /** « sur moins d'un mois de location », « sur 7 mois de location » ; absent quand l'année est complète ou inconnue : le chiffre est alors directement comparable. */
  precision?: string;
  /** Loyer annuel du bail (12 mois de loyer hors charges) ÷ prix d'achat, en dixièmes de pour cent ; absent si l'année est déjà complète ou le bail inconnu. */
  bruteAnnualiseeDixiemes?: number;
};

const JOUR = 86_400_000;
const jourNumero = (iso: string) => { const [a, m, j] = iso.split("-").map(Number); return Math.floor(Date.UTC(a, m - 1, j) / JOUR); };

/** Nombre de jours loués dans l'année, du 1er janvier à aujourd'hui (ou au 31 décembre pour une année passée). Les périodes qui se chevauchent ne sont comptées qu'une fois. */
export function joursLoues(baux: BailRentabilite[], annee: number, aujourdhui: string): number {
  const debutAnnee = jourNumero(`${annee}-01-01`), finAnnee = Math.min(jourNumero(`${annee}-12-31`), jourNumero(aujourdhui));
  const plages = baux
    .map((b) => [Math.max(jourNumero(b.date_debut), debutAnnee), Math.min(b.date_fin ? jourNumero(b.date_fin) : finAnnee, finAnnee)] as const)
    .filter(([d, f]) => f >= d).sort((x, y) => x[0] - y[0]);
  let total = 0, finPrecedente = -Infinity;
  for (const [d, f] of plages) {
    const debut = Math.max(d, finPrecedente + 1);
    if (f >= debut) total += f - debut + 1;
    finPrecedente = Math.max(finPrecedente, f);
  }
  return total;
}

/** « moins d'un mois », « 1 mois », « 7 mois » : la durée de location, arrondie au mois le plus proche. */
export function dureeLisible(jours: number): string {
  const mois = Math.round(jours / (365 / 12));
  return mois < 1 ? "moins d'un mois" : `${mois} mois`;
}

/** Le bail à retenir pour annualiser : le plus récent de l'année. */
const bailRetenu = (baux: BailRentabilite[]) => [...baux].sort((a, b) => b.date_debut.localeCompare(a.date_debut))[0] ?? null;

/**
 * Null s'il n'y a pas de prix d'achat : on ne devine rien. Calcul sur des entiers (centimes), un seul arrondi à la fin.
 * Avec les baux de l'année, précise sur combien de temps le logement a été loué et donne la rentabilité brute annualisée (12 loyers du bail ÷ prix d'achat) :
 * un logement loué depuis deux jours ne doit pas afficher « 1 % » comme s'il rapportait si peu.
 */
export function calculerRentabilite(d: { prixAchatCents: number | null; loyersCents: number; depensesProprietaireCents: number; baux?: BailRentabilite[]; annee?: number; aujourdhui?: string }): Rentabilite | null {
  if (!d.prixAchatCents || d.prixAchatCents <= 0) return null;
  const connu = d.baux && d.baux.length > 0 && d.annee !== undefined && d.aujourdhui !== undefined;
  const jours = connu ? joursLoues(d.baux!, d.annee!, d.aujourdhui!) : undefined;
  const partielle = jours !== undefined && jours > 0 && jours < 360;
  const bail = partielle ? bailRetenu(d.baux!) : null;
  return {
    bruteDixiemes: Math.round((d.loyersCents * 1000) / d.prixAchatCents),
    netteDixiemes: Math.round(((d.loyersCents - d.depensesProprietaireCents) * 1000) / d.prixAchatCents),
    joursLoues: jours,
    precision: partielle ? `sur ${dureeLisible(jours!)} de location` : undefined,
    bruteAnnualiseeDixiemes: bail && bail.loyer_cents > 0 ? Math.round((bail.loyer_cents * 12 * 1000) / d.prixAchatCents) : undefined,
  };
}

/** « 4,5 % » à partir de dixièmes de pour cent. */
export const pourcentLisible = (dixiemes: number) => `${(dixiemes / 10).toFixed(1).replace(".", ",").replace("-", "−")} %`;

export type DepenseDatee = { date_paiement: string; montant_cents: number; lot_id: string | null; categorie: string };

/**
 * Les dépenses d'un mois, pour le cash-flow. Quand un crédit est renseigné sur le logement, sa mensualité contient déjà les intérêts :
 * les dépenses saisies en « Intérêts d'emprunt » pour ce logement n'y sont pas recomptées (`interetsIgnoresCents` dit combien, pour l'afficher).
 */
export function depensesDuMois(depenses: DepenseDatee[], mois: string, lotsAvecCredit: ReadonlySet<string>, dansLeChoix: (lotId: string | null) => boolean = () => true) {
  let total = 0, ignores = 0;
  for (const d of depenses) {
    if (!d.date_paiement.startsWith(mois) || !dansLeChoix(d.lot_id)) continue;
    if (d.categorie === "interets_emprunt" && d.lot_id !== null && lotsAvecCredit.has(d.lot_id)) { ignores += d.montant_cents; continue; }
    total += d.montant_cents;
  }
  return { totalCents: total, interetsIgnoresCents: ignores };
}
