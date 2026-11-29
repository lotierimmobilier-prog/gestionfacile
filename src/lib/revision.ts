// Lettre de révision annuelle du loyer (loi du 6 juillet 1989, art. 17-1).
import { euros } from "./argent";
import { dateLongue } from "./dates";

export type Simulation = {
  possible: boolean; code: string; message?: string | null; date_revision?: string; trimestre?: number;
  annee_ancienne?: number; annee_nouvelle?: number; indice_ancien?: number; indice_nouveau?: number;
  ancien_loyer_cents?: number; nouveau_loyer_cents?: number; indice_code?: "IRL" | "ILC";
};
export type Revision = {
  id: string; bail_id: string; date_revision: string; demandee_le: string; trimestre: number;
  annee_ancienne: number; annee_nouvelle: number; indice_ancien: number; indice_nouveau: number;
  ancien_loyer_cents: number; nouveau_loyer_cents: number; annulee_le: string | null; indice_code?: "IRL" | "ILC";
};

export const trimestreLisible = (t: number) => `${t}${t === 1 ? "er" : "e"} trimestre`;
const indice = (v: number) => Number(v).toFixed(2).replace(".", ",");

export type Courrier = { titre: string; paragraphes: string[]; lignes: [string, string][]; mention: string; nomFichier: string };

export function composerLettreRevision(d: {
  bailleur: string; locataire: string; logement: string; trimestre: number; anneeAncienne: number; anneeNouvelle: number;
  indiceAncien: number; indiceNouveau: number; ancienLoyerCents: number; nouveauLoyerCents: number; chargesCents: number;
  demandeeLe: string; faitLe: string; indiceCode?: "IRL" | "ILC";
}): Courrier {
  const lignes: [string, string][] = [["Nouveau loyer hors charges", euros(d.nouveauLoyerCents)]];
  if (d.chargesCents > 0) lignes.push(["Provision pour charges", euros(d.chargesCents)], ["Total mensuel", euros(d.nouveauLoyerCents + d.chargesCents)]);
  return {
    titre: "Révision annuelle du loyer",
    paragraphes: [
      `${d.locataire},`,
      `Le bail du ${d.indiceCode === "ILC" ? "local" : "logement"} situé ${d.logement} prévoit la révision annuelle du loyer selon l'indice ${d.indiceCode === "ILC" ? "des loyers commerciaux (ILC)" : "de référence des loyers (IRL)"} publié par l'Insee.`,
      `Indice du ${trimestreLisible(d.trimestre)} ${d.anneeNouvelle} : ${indice(d.indiceNouveau)}. Indice du ${trimestreLisible(d.trimestre)} ${d.anneeAncienne} : ${indice(d.indiceAncien)}.`,
      `Calcul : ${euros(d.ancienLoyerCents)} × ${indice(d.indiceNouveau)} ÷ ${indice(d.indiceAncien)} = ${euros(d.nouveauLoyerCents)}.`,
      `Le nouveau loyer s'applique à compter du ${dateLongue(d.demandeeLe)}, date de la présente demande, sans effet sur les loyers antérieurs.`,
    ],
    lignes,
    mention: `Fait le ${dateLongue(d.faitLe)}.`,
    nomFichier: `revision-loyer-${d.demandeeLe}.pdf`,
  };
}
