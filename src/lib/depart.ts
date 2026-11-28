// Décompte de sortie : ce que devient le dépôt de garantie au départ du locataire.
import { euros } from "./argent";
import { dateLongue } from "./dates";
import type { Courrier } from "./revision";

export type Decompte = {
  depot_cents: number; avance_cents: number; impayes_cents: number; retenues_cents: number;
  retenues: { libelle: string; montant_cents: number }[]; mois_retard: number; majoration_cents: number;
  restitution_cents: number; reste_du_cents: number; date_sortie: string; date_limite: string; edl_conforme: boolean; date_restitution: string;
};
export type Depart = {
  id: string; bail_id: string; date_sortie: string; edl_conforme: boolean; date_limite: string;
  retenues: Decompte["retenues"]; statut: "ouvert" | "cloture"; restitution_cents: number | null; restitue_le: string | null;
  nouvelle_adresse: string | null; nouveau_code_postal: string | null; nouvelle_ville: string | null;
};

/** Les lignes chiffrées du décompte, communes à l'écran et au PDF. */
export function lignesDecompte(k: Decompte): [string, string][] {
  const lignes: [string, string][] = [["Dépôt de garantie versé", euros(k.depot_cents)]];
  if (k.avance_cents > 0) lignes.push(["Loyers payés d'avance", euros(k.avance_cents)]);
  if (k.impayes_cents > 0) lignes.push(["Loyers et charges restant dus", euros(-k.impayes_cents)]);
  for (const r of k.retenues) lignes.push([r.libelle, euros(-r.montant_cents)]);
  if (k.majoration_cents > 0) lignes.push([`Majoration pour restitution tardive (${k.mois_retard} mois)`, euros(k.majoration_cents)]);
  lignes.push(k.reste_du_cents > 0 ? ["Total restant dû par le locataire", euros(k.reste_du_cents)] : ["Total restitué", euros(k.restitution_cents)]);
  return lignes;
}

export function composerDecompte(d: { bailleur: string; locataire: string; logement: string; decompte: Decompte; faitLe: string }): Courrier {
  const k = d.decompte;
  return {
    titre: "Décompte de sortie",
    paragraphes: [
      `${d.locataire},`,
      `Vous avez quitté le logement situé ${d.logement} et rendu les clés le ${dateLongue(k.date_sortie)}. Voici le décompte de votre dépôt de garantie.`,
      k.edl_conforme ? "L'état des lieux de sortie est conforme à l'état des lieux d'entrée."
        : "L'état des lieux de sortie fait apparaître des différences avec l'état des lieux d'entrée ; les retenues correspondantes sont détaillées ci-dessous.",
      k.reste_du_cents > 0 ? "Le dépôt de garantie ne couvre pas les sommes dues : je vous remercie de régler le solde."
        : `La somme vous est restituée le ${dateLongue(k.date_restitution)}.`,
    ],
    lignes: lignesDecompte(k),
    mention: `Fait le ${dateLongue(d.faitLe)}.`,
    nomFichier: `decompte-sortie-${k.date_sortie}.pdf`,
  };
}
