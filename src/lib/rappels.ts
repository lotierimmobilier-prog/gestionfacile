// Tâches et échéances saisies par le bailleur : libellés et classement (en retard, bientôt, plus tard).
export const REPETITIONS = [
  { code: "aucune", libelle: "Une seule fois" }, { code: "mensuelle", libelle: "Chaque mois" },
  { code: "trimestrielle", libelle: "Chaque trimestre" }, { code: "annuelle", libelle: "Chaque année" },
] as const;
export const libelleRepetition = (code: string) => REPETITIONS.find((r) => r.code === code)?.libelle ?? code;

export type Rappel = { id: string; lot_id: string | null; titre: string; notes: string | null; echeance: string; repetition: string; fait_le: string | null };

/** Nombre de jours entre deux dates « AAAA-MM-JJ » (négatif si l'échéance est passée). Sans fuseau : des dates calendaires, pas des instants. */
export function joursAvant(echeance: string, aujourdhui: string): number {
  const t = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  return Math.round((t(echeance) - t(aujourdhui)) / 86_400_000);
}

export const FENETRE_BIENTOT_JOURS = 7;

/** Les tâches non faites rangées par urgence, de la plus pressante à la plus lointaine. */
export function classerRappels(rappels: Rappel[], aujourdhui: string) {
  const ouverts = rappels.filter((r) => !r.fait_le).sort((a, b) => a.echeance.localeCompare(b.echeance));
  return {
    enRetard: ouverts.filter((r) => joursAvant(r.echeance, aujourdhui) < 0),
    bientot: ouverts.filter((r) => { const j = joursAvant(r.echeance, aujourdhui); return j >= 0 && j <= FENETRE_BIENTOT_JOURS; }),
    plusTard: ouverts.filter((r) => joursAvant(r.echeance, aujourdhui) > FENETRE_BIENTOT_JOURS),
    faits: rappels.filter((r) => r.fait_le).sort((a, b) => (b.fait_le ?? "").localeCompare(a.fait_le ?? "")),
  };
}

/** « en retard de 3 jours », « aujourd'hui », « demain », « dans 5 jours ». */
export function delaiLisible(jours: number): string {
  if (jours < 0) return `en retard de ${-jours} jour${-jours > 1 ? "s" : ""}`;
  if (jours === 0) return "aujourd'hui";
  if (jours === 1) return "demain";
  return `dans ${jours} jours`;
}
