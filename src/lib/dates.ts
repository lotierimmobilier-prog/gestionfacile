const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « 2026-11-27 » → « 27 novembre 2026 ». Calcul sur la chaîne : aucun décalage de fuseau possible. */
export function dateLongue(iso: string): string {
  const [annee, mois, jour] = iso.split("-").map(Number);
  return `${jour === 1 ? "1er" : jour} ${MOIS[mois - 1]} ${annee}`;
}

const jourLisible = (jour: number) => (jour === 1 ? "1er" : String(jour));

/** « 2026-03-01 » → « mars 2026 ». */
export function moisAnnee(iso: string): string {
  const [annee, mois] = iso.split("-").map(Number);
  return `${MOIS[mois - 1]} ${annee}`;
}

/** Mois entier → « avril 2026 » ; mois partiel → « du 15 au 31 mars 2026 ». */
export function periodeLisible(debut: string, fin: string): string {
  const [annee, mois, jourDebut] = debut.split("-").map(Number);
  // Sur plusieurs mois, on nomme les deux dates : « du 1er octobre au 1er décembre 2026 ».
  if (fin.slice(0, 7) !== debut.slice(0, 7)) return `du ${dateLongue(debut)} au ${dateLongue(fin)}`;
  const jourFin = Number(fin.slice(8, 10));
  const dernier = new Date(Date.UTC(annee, mois, 0)).getUTCDate();
  if (jourDebut === 1 && jourFin === dernier) return moisAnnee(debut);
  return `du ${jourLisible(jourDebut)} au ${jourLisible(jourFin)} ${moisAnnee(debut)}`;
}

/** Date du jour à Paris, au format « AAAA-MM-JJ ». */
export const aujourdhuiParis = (maintenant = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(maintenant);
