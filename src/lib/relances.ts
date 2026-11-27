// Lettres de relance d'un loyer impayé : rappel, second rappel, mise en demeure.
// Les formulations restent factuelles ; à faire relire avant un usage contentieux.
import { euros } from "./argent";
import { dateLongue } from "./dates";
import type { Courrier } from "./revision";

export const LIBELLE_RELANCE: Record<number, string> = { 1: "Relance simple", 2: "Seconde relance", 3: "Mise en demeure" };
export type Relance = { id: string; bail_id: string; niveau: number; date_relance: string; jours_retard: number; reste_cents: number; impaye_depuis: string };
export type RelanceDue = { niveau: number; jours_retard: number; reste_cents: number; impaye_depuis: string };

export function composerRelance(d: { bailleur: string; locataire: string; logement: string; niveau: number; resteCents: number; impayeDepuis: string; faitLe: string }): Courrier {
  const du = `${euros(d.resteCents)}`, depuis = dateLongue(d.impayeDepuis);
  const corps: Record<number, { titre: string; texte: string[]; fichier: string }> = {
    1: { titre: "Rappel de loyer", fichier: "rappel-loyer", texte: [
      `Sauf erreur de ma part, le loyer du logement situé ${d.logement} n'est pas réglé en totalité. Il reste dû ${du}, le plus ancien impayé datant du ${depuis}.`,
      "Il s'agit sans doute d'un oubli. Je vous remercie de bien vouloir régulariser dès réception de ce courrier, ou de me contacter si vous rencontrez une difficulté.",
    ] },
    2: { titre: "Second rappel de loyer", fichier: "second-rappel-loyer", texte: [
      `Malgré mon précédent rappel, le loyer du logement situé ${d.logement} reste impayé. Vous devez à ce jour ${du}, le plus ancien impayé datant du ${depuis}.`,
      "Je vous demande de régler cette somme sans délai. Si vous traversez une difficulté passagère, prenez contact avec moi rapidement : un échéancier peut être convenu.",
    ] },
    3: { titre: "Mise en demeure de payer", fichier: "mise-en-demeure", texte: [
      `Mes précédents rappels sont restés sans effet. Vous restez devoir ${du} au titre des loyers et charges du logement situé ${d.logement}, le plus ancien impayé datant du ${depuis}.`,
      "Par la présente, je vous mets en demeure de régler cette somme dans un délai de huit jours à compter de la réception de ce courrier.",
      "À défaut, je me verrai dans l'obligation d'engager les démarches prévues par le bail et par la loi pour en obtenir le recouvrement.",
    ] },
  };
  const c = corps[d.niveau] ?? corps[1];
  return {
    titre: c.titre, paragraphes: [`${d.locataire},`, ...c.texte], lignes: [["Total restant dû", du]],
    mention: `Fait le ${dateLongue(d.faitLe)}.`, nomFichier: `${c.fichier}-${d.faitLe}.pdf`,
  };
}
