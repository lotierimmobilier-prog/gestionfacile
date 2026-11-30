// Tableau de bord : un préavis reçu et encore en cours devient une tâche « À faire ».
import { joursAvant } from "./rappels";

export type PreavisEnCours = { bailId: string; locataire: string; finPreavis: string };
export type TachePreavis = { bailId: string; locataire: string; fin: string; jours: number; titre: string };

const jjmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Garde les préavis dont la fin n'est pas passée (aujourd'hui compris), du plus proche au plus lointain,
 * et rédige le libellé. `aujourdhui` est une date AAAA-MM-JJ (fuseau Europe/Paris).
 */
export function tachesPreavis(preavis: PreavisEnCours[], aujourdhui: string): TachePreavis[] {
  return preavis
    .filter((p) => p.finPreavis >= aujourdhui)
    .sort((a, b) => a.finPreavis.localeCompare(b.finPreavis))
    .map((p) => ({ bailId: p.bailId, locataire: p.locataire, fin: p.finPreavis, jours: joursAvant(p.finPreavis, aujourdhui),
      titre: `Préavis de ${p.locataire} : fin le ${jjmm(p.finPreavis)}, fixer l'état des lieux de sortie` }));
}
