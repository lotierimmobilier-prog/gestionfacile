// Candidats locataires : les statuts d'un dossier, dans l'ordre où il avance.
export const STATUTS_CANDIDAT = [
  { code: "nouveau", libelle: "Nouveau" }, { code: "visite", libelle: "Visite prévue" }, { code: "dossier", libelle: "Dossier reçu" },
  { code: "retenu", libelle: "Retenu" }, { code: "refuse", libelle: "Refusé" },
] as const;
export const libelleStatutCandidat = (code: string) => STATUTS_CANDIDAT.find((s) => s.code === code)?.libelle ?? code;
export const TON_CANDIDAT: Record<string, "neutre" | "ok" | "alerte" | "bloquant" | "marque"> = { nouveau: "marque", visite: "alerte", dossier: "marque", retenu: "ok", refuse: "neutre" };

export type Candidat = {
  id: string; lot_id: string; prenom: string; nom: string; email: string | null; telephone: string | null; statut: string;
  date_visite: string | null; revenus_mensuels_cents: number | null; notes: string | null; created_at: string;
};

export const nomCandidat = (c: Pick<Candidat, "prenom" | "nom">) => [c.prenom, c.nom].filter(Boolean).join(" ");

/** Les candidats rangés par statut, dans l'ordre du dossier ; un statut vide n'apparaît pas. Les plus récents d'abord dans chaque statut. */
export function parStatut(candidats: Candidat[]) {
  return STATUTS_CANDIDAT.map((s) => ({
    ...s, candidats: candidats.filter((c) => c.statut === s.code).sort((a, b) => b.created_at.localeCompare(a.created_at)),
  })).filter((g) => g.candidats.length > 0);
}
