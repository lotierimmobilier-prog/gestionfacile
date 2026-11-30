// Assurance habitation du locataire : ce que le bailleur doit voir, et la tâche « À faire » qui en découle.
import { dateLongue } from "./dates";
import { joursAvant } from "./rappels";

export type EtatAssurance = { code: "aucune" | "bientot" | "expiree" | "valable"; libelle: string; jours: number | null };

/** Où en est l'attestation de ce locataire ? `fin` : date de fin de validité notée, `aujourdhui` : AAAA-MM-JJ (Europe/Paris). */
export function etatAssurance(fin: string | null | undefined, aujourdhui: string): EtatAssurance {
  if (!fin) return { code: "aucune", libelle: "Aucune attestation notée", jours: null };
  const jours = joursAvant(fin, aujourdhui);
  if (jours < 0) return { code: "expiree", libelle: `Attestation expirée depuis le ${dateLongue(fin)}`, jours };
  if (jours <= 30) return { code: "bientot", libelle: `Attestation valable jusqu'au ${dateLongue(fin)}, à renouveler`, jours };
  return { code: "valable", libelle: `Attestation valable jusqu'au ${dateLongue(fin)}`, jours };
}

export type AssuranceASuivre = { bailId: string; locataire: string; fin: string | null };
export type TacheAssurance = { bailId: string; locataire: string; titre: string; expiree: boolean };

/** Une tâche par location dont l'attestation manque ou arrive à terme (la liste vient de la vue assurances_a_suivre). */
export function tachesAssurance(suivis: AssuranceASuivre[], aujourdhui: string): TacheAssurance[] {
  return suivis.map((s) => {
    const etat = etatAssurance(s.fin, aujourdhui);
    const titre = etat.code === "aucune" ? `Attestation d'assurance de ${s.locataire} : à demander`
      : etat.code === "expiree" ? `Attestation d'assurance de ${s.locataire} : expirée, à redemander`
      : `Attestation d'assurance de ${s.locataire} : à renouveler avant le ${dateLongue(s.fin!)}`;
    return { bailId: s.bailId, locataire: s.locataire, titre, expiree: etat.code === "expiree" || etat.code === "aucune" };
  });
}
