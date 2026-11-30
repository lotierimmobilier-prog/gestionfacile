// Couleurs par défaut des documents PDF (charte « Sauge », novembre 2026) : les mêmes valeurs que le site (globals.css).
// Un compte qui a choisi sa propre couleur garde la sienne pour l'accent ; le texte et les filets restent ceux-ci.
import { rgb } from "pdf-lib";

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

export const COULEUR_DEFAUT = "#3e6b50";
export const FORET = hex("#1d3a2b");          // texte
export const BRUME = hex("#566a5d");          // texte secondaire
export const MOUSSE = hex(COULEUR_DEFAUT);    // accent par défaut
export const TRAIT = hex("#d5dfcf");          // filets
export const FOND_PALE = hex("#f1f5ec");      // encadrés (plus clair que le fond du site : sobre à l'impression)
export const FOND_LIGNE = hex("#f7f9f4");     // une ligne sur deux d'un tableau
export const TEXTE_SUR_ACCENT = hex("#d4e3d4"); // petit texte sur le bandeau d'accent

/** L'accent d'un document : la couleur du compte si elle est valable, sinon la sauge. */
export function accentDe(couleur: string | null | undefined) {
  return couleur && /^#[0-9a-f]{6}$/i.test(couleur) ? hex(couleur) : MOUSSE;
}
