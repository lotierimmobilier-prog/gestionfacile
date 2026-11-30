// L'aide au logement (CAF ou MSA) ne concerne que les baux d'habitation.
// Un garage ou parking, un bail commercial ou professionnel n'y ouvre pas droit :
// ni le bloc « Aide au logement », ni l'attestation de loyer pour la CAF, ni l'aide
// sur l'appel de loyer ou l'envoi groupé n'ont de sens pour eux.
import type { TypeBail } from "./types";

const BAUX_HABITATION: readonly TypeBail[] = ["vide", "meuble", "mobilite", "etudiant"];

/** Ce bail ouvre-t-il droit à l'aide au logement ? Un type inconnu ou absent n'y ouvre pas droit. */
export function ouvreDroitAide(type: string | null | undefined): boolean {
  return BAUX_HABITATION.includes(type as TypeBail);
}

/** Aide à faire figurer sur un appel de loyer : nulle pour un bail hors habitation, même si une valeur traîne en base. */
export function aideRetenue(type: string | null | undefined, organisme: "caf" | "msa" | null | undefined, cents: number | null | undefined): { organisme: "caf" | "msa"; cents: number } | null {
  if (!ouvreDroitAide(type) || !organisme || !cents || cents <= 0) return null;
  return { organisme, cents };
}
