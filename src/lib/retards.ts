// Loyers en retard, regroupés par location : résumé du tableau de bord, tri et filtre de la page « Retards ».
// Les retards sont ceux que fournissent les vues SQL (echeances_etat.en_retard) : ce module ne les recalcule pas.
import { joursAvant } from "./rappels";

export type Retard = {
  bailId: string; locataire: string; logement: string;
  /** Propriétaire (mandant) du logement, sur un compte d'agence ; vide sinon. */
  proprietaire?: { id: string; nom: string } | null;
  resteCents: number; echeances: number;
  /** Date d'échéance la plus ancienne parmi les loyers en retard (« AAAA-MM-JJ »). */
  depuis: string;
};

export type CritereTri = "montant" | "anciennete" | "proprietaire";
export type SensTri = "asc" | "desc";
export const CRITERES: readonly CritereTri[] = ["montant", "anciennete", "proprietaire"];

export const pluriel = (n: number, mot: string, motPluriel = `${mot}s`) => `${n} ${n > 1 ? motPluriel : mot}`;

/** Nombre de jours de retard du plus ancien loyer impayé (0 si l'échéance est aujourd'hui ou à venir). */
export const joursDeRetard = (r: Pick<Retard, "depuis">, aujourdhui: string) => Math.max(0, -joursAvant(r.depuis, aujourdhui));

export function totalRetards(retards: Pick<Retard, "resteCents" | "echeances">[]): { locataires: number; resteCents: number; echeances: number } {
  return { locataires: retards.length, resteCents: retards.reduce((s, r) => s + r.resteCents, 0), echeances: retards.reduce((s, r) => s + r.echeances, 0) };
}

/** Sens naturel de chaque critère : le plus gros montant, le plus ancien, puis l'ordre alphabétique du propriétaire. */
export const SENS_PAR_DEFAUT: Record<CritereTri, SensTri> = { montant: "desc", anciennete: "desc", proprietaire: "asc" };

const cle = (r: Retard) => r.proprietaire?.nom ?? "";

/** Tri stable, sans modifier la liste d'origine. Égalité : montant le plus fort d'abord, puis nom du locataire. */
export function trierRetards(retards: Retard[], critere: CritereTri, sens: SensTri = SENS_PAR_DEFAUT[critere]): Retard[] {
  const signe = sens === "asc" ? 1 : -1;
  const comparer = (a: Retard, b: Retard): number => {
    if (critere === "montant") return a.resteCents - b.resteCents;
    // Plus ancien = date d'échéance la plus petite : « décroissant » met donc le retard le plus ancien en tête.
    if (critere === "anciennete") return -a.depuis.localeCompare(b.depuis);
    // Les locations sans propriétaire se rangent après les autres, quel que soit le sens.
    return cle(a).localeCompare(cle(b), "fr", { sensitivity: "base" });
  };
  return [...retards].sort((a, b) => {
    if (critere === "proprietaire" && (!a.proprietaire !== !b.proprietaire)) return a.proprietaire ? -1 : 1;
    return signe * comparer(a, b) || b.resteCents - a.resteCents || a.locataire.localeCompare(b.locataire, "fr", { sensitivity: "base" });
  });
}

export type FiltreRetards = { proprietaire?: string; texte?: string; minCents?: number };

const sansAccent = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** `proprietaire` : identifiant du propriétaire, ou « aucun » pour les logements sans propriétaire. */
export function filtrerRetards(retards: Retard[], f: FiltreRetards): Retard[] {
  const mots = sansAccent((f.texte ?? "").trim()).split(/\s+/).filter(Boolean);
  return retards.filter((r) => {
    if (f.proprietaire === "aucun" ? r.proprietaire : f.proprietaire && r.proprietaire?.id !== f.proprietaire) return false;
    if (f.minCents && r.resteCents < f.minCents) return false;
    const foin = sansAccent(`${r.locataire} ${r.logement} ${r.proprietaire?.nom ?? ""}`);
    return mots.every((m) => foin.includes(m));
  });
}

/** Regroupe les échéances en retard par location (les locations sans retard n'apparaissent pas). */
export function regrouperRetards<L extends { id: string; locataire: string; logement: string; proprietaire?: Retard["proprietaire"] }>(
  locations: L[], enRetard: { bail_id: string; reste_cents: number; date_echeance: string }[],
): Retard[] {
  return locations.flatMap((l) => {
    const siennes = enRetard.filter((e) => e.bail_id === l.id);
    if (!siennes.length) return [];
    return [{ bailId: l.id, locataire: l.locataire, logement: l.logement, proprietaire: l.proprietaire ?? null,
      resteCents: siennes.reduce((s, e) => s + e.reste_cents, 0), echeances: siennes.length,
      depuis: siennes.map((e) => e.date_echeance).sort()[0] }];
  });
}
