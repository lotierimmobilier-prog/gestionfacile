// Régularisation annuelle des charges : détail du prorata sur la période d'occupation, commun à l'écran et au document remis au locataire.
import { euros } from "./argent";
import { dateLongue } from "./dates";
import type { Courrier } from "./revision";

/** Ce que renvoie la simulation (et ce que conserve la régularisation enregistrée). Les champs de détail manquent sur les régularisations d'avant le prorata. */
export type DetailRegularisation = {
  periode_debut?: string; periode_fin?: string;
  charges_reelles_cents: number; provisions_cents: number; solde_cents: number; depenses?: number;
  /** Charges récupérables de la période entière, avant prorata. */
  charges_totales_cents?: number | null;
  occupation_debut?: string | null; occupation_fin?: string | null;
  /** Mois (fractionnaires) occupés par le locataire, et mois de la période régularisée. */
  mois_occupes?: number | string | null; mois_periode?: number | string | null;
};

/** « 4 », « 3,67 » : un nombre de mois, sans décimales inutiles. */
export function moisLisible(n: number | string): string {
  const v = Math.round(Number(n) * 100) / 100;
  return Number.isInteger(v) ? String(v) : String(v).replace(".", ",");
}

/** Le prorata s'applique-t-il ? (le locataire n'a pas occupé toute la période) */
export function prorataApplique(d: DetailRegularisation): boolean {
  return d.mois_occupes != null && d.mois_periode != null && Number(d.mois_periode) > 0 && Number(d.mois_occupes) < Number(d.mois_periode) - 1e-9;
}

/** Les lignes chiffrées : charges de la période, prorata détaillé, provisions, solde. */
export function lignesRegularisation(d: DetailRegularisation): [string, string][] {
  const lignes: [string, string][] = [];
  const detail = d.charges_totales_cents != null && d.occupation_debut && d.occupation_fin && d.mois_occupes != null && d.mois_periode != null;
  if (detail && prorataApplique(d)) {
    lignes.push(["Charges récupérables payées sur la période", euros(d.charges_totales_cents!)]);
    lignes.push([`Occupation du ${dateLongue(d.occupation_debut!)} au ${dateLongue(d.occupation_fin!)} : ${moisLisible(d.mois_occupes!)} mois sur ${moisLisible(d.mois_periode!)}`, ""]);
    lignes.push([`Part du locataire (${moisLisible(d.mois_occupes!)}/${moisLisible(d.mois_periode!)} de ${euros(d.charges_totales_cents!)})`, euros(d.charges_reelles_cents)]);
  } else {
    lignes.push(["Charges récupérables payées", euros(d.charges_reelles_cents)]);
  }
  lignes.push(["Provisions appelées au locataire", euros(d.provisions_cents)]);
  lignes.push([d.solde_cents > 0 ? "Complément à régler par le locataire" : d.solde_cents < 0 ? "Trop-perçu restitué au locataire" : "Solde", euros(Math.abs(d.solde_cents))]);
  return lignes;
}

/** La phrase qui explique le prorata, ou null si le locataire a occupé toute la période. */
export function phraseProrata(d: DetailRegularisation): string | null {
  if (!prorataApplique(d) || d.charges_totales_cents == null || !d.occupation_debut || !d.occupation_fin) return null;
  return `Vous avez occupé le logement du ${dateLongue(d.occupation_debut)} au ${dateLongue(d.occupation_fin)}, soit ${moisLisible(d.mois_occupes!)} mois sur les ${moisLisible(d.mois_periode!)} de la période : les charges de la période (${euros(d.charges_totales_cents)}) vous sont facturées au prorata de cette occupation.`;
}

export function composerRegularisation(d: { bailleur: string; locataire: string; logement: string; regularisation: DetailRegularisation & { periode_debut: string; periode_fin: string }; faitLe: string }): Courrier {
  const r = d.regularisation;
  const prorata = phraseProrata(r);
  return {
    titre: "Régularisation des charges",
    paragraphes: [
      `${d.locataire},`,
      `Voici la régularisation des charges du logement situé ${d.logement}, pour la période du ${dateLongue(r.periode_debut)} au ${dateLongue(r.periode_fin)}.`,
      ...(prorata ? [prorata] : []),
      r.solde_cents > 0 ? "Les provisions versées ne couvrent pas les charges : je vous remercie de régler le complément."
        : r.solde_cents < 0 ? "Les provisions versées dépassent les charges : le trop-perçu est porté à votre crédit et vous est restitué ou déduit de vos prochains loyers."
        : "Les provisions versées correspondent exactement aux charges : rien n'est à régler.",
    ],
    lignes: lignesRegularisation(r),
    mention: `Fait le ${dateLongue(d.faitLe)}.`,
    nomFichier: `regularisation-charges-${r.periode_debut}-${r.periode_fin}.pdf`,
  };
}
