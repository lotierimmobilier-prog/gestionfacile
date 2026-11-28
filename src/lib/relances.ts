// Lettres de relance d'un loyer impayé : rappel, second rappel, mise en demeure.
// Les formulations restent factuelles ; à faire relire avant un usage contentieux.
import { euros } from "./argent";
import { dateLongue } from "./dates";
import { MODELES_ORIGINE, remplirModele, type CodeModele, type Modele } from "./modeles";
import type { Courrier } from "./revision";

export const LIBELLE_RELANCE: Record<number, string> = { 1: "Relance simple", 2: "Seconde relance", 3: "Dernier rappel", 4: "Mise en demeure" };
/** La mise en demeure part en lettre recommandée avec avis de réception, pas par e-mail. */
export const NIVEAU_RECOMMANDE = 4;
export type Relance = { id: string; bail_id: string; niveau: number; date_relance: string; jours_retard: number; reste_cents: number; impaye_depuis: string; modele_titre: string | null; modele_corps: string | null; automatique: boolean };
export type RelanceDue = { niveau: number; jours_retard: number; reste_cents: number; impaye_depuis: string; recommande?: boolean };

/** `modele` : le texte que le compte a réécrit, s'il y en avait un le jour de la relance. */
export function composerRelance(d: { bailleur: string; locataire: string; logement: string; niveau: number; resteCents: number; impayeDepuis: string; faitLe: string; modele?: Modele | null }): Courrier {
  const du = euros(d.resteCents);
  const origine = MODELES_ORIGINE[`relance_${d.niveau}` as CodeModele] ?? MODELES_ORIGINE.relance_1;
  const modele = d.modele?.corps ? d.modele : origine;
  const texte = remplirModele(modele.corps, { locataire: d.locataire, logement: d.logement, montant: du, depuis: dateLongue(d.impayeDepuis), bailleur: d.bailleur, date: dateLongue(d.faitLe) });
  return {
    titre: modele.titre, paragraphes: [`${d.locataire},`, ...texte], lignes: [["Total restant dû", du]],
    mention: `Fait le ${dateLongue(d.faitLe)}.${d.niveau === NIVEAU_RECOMMANDE ? " Lettre recommandée avec avis de réception." : ""}`, nomFichier: `${origine.fichier}-${d.faitLe}.pdf`,
  };
}
