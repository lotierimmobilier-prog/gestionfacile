// Compte rendu de gestion : le relevé que l'agence remet au propriétaire mandant.
// Il se calcule sur les sommes encaissées pendant la période, dépôts de garantie exclus.
import { euros } from "./argent";
import { dateLongue, periodeLisible } from "./dates";
import type { Courrier } from "./revision";

export type DetailCrg = {
  encaissements: { date: string; lot: string; locataire: string | null; montant_cents: number }[];
  depenses: { date: string; lot: string; libelle: string; montant_cents: number }[];
};
export type Crg = {
  id: string; mandat_id: string; numero: number; periode_debut: string; periode_fin: string;
  encaisse_cents: number; depots_garantie_cents: number; honoraires_ht_cents: number; tva_cents: number;
  depenses_cents: number; gli_cents: number; net_cents: number; reversement_cents: number; statut: "valide" | "annule";
  detail: DetailCrg & { taux_honoraires: number; taux_tva: number };
};
export type SimulationCrg = DetailCrg & {
  encaisse_cents: number; depots_garantie_cents: number; honoraires_ht_cents: number; tva_cents: number;
  depenses_cents: number; gli_cents: number; net_cents: number; reversement_cents: number; taux_honoraires: number; taux_tva: number;
};

export const taux = (t: number) => String(Number(t)).replace(".", ",");

/** Les lignes chiffrées du compte rendu, communes à l'écran et au PDF. */
export function lignesCrg(c: { encaisseCents: number; honorairesHtCents: number; tvaCents: number; depensesCents: number; netCents: number;
  tauxHonoraires: number; tauxTva: number; gliCents?: number }): [string, string][] {
  const gli: [string, string][] = c.gliCents ? [["Garantie des loyers impayés", euros(-c.gliCents)]] : [];
  return [
    ["Loyers et charges encaissés", euros(c.encaisseCents)],
    [`Honoraires de gestion (${taux(c.tauxHonoraires)} % HT)`, euros(-c.honorairesHtCents)],
    [`TVA sur honoraires (${taux(c.tauxTva)} %)`, euros(-c.tvaCents)],
    ["Dépenses payées pour votre compte", euros(-c.depensesCents)],
    ...gli,
    c.netCents >= 0 ? ["Total à vous reverser", euros(c.netCents)] : ["Total : solde débiteur, reporté", euros(c.netCents)],
  ];
}

export function composerCrg(c: DetailCrg & {
  numero: number; mandatNumero: number; proprietaire: string; periodeDebut: string; periodeFin: string; faitLe: string;
  encaisseCents: number; depotsGarantieCents: number; honorairesHtCents: number; tvaCents: number; depensesCents: number;
  netCents: number; reversementCents: number; tauxHonoraires: number; tauxTva: number; gliCents?: number;
}): Courrier {
  const periode = periodeLisible(c.periodeDebut, c.periodeFin);
  const paragraphes = [
    `${c.proprietaire},`,
    `Mandat n° ${c.mandatNumero}. Voici le compte rendu de notre gestion pour la période ${periode.startsWith("du ") ? periode : `: ${periode}`}.`,
    c.encaissements.length
      ? `Encaissements. ${c.encaissements.map((e) => `${dateLongue(e.date)}, ${e.lot}${e.locataire ? `, ${e.locataire}` : ""} : ${euros(e.montant_cents)}`).join(" ; ")}.`
      : "Aucun encaissement sur la période.",
  ];
  if (c.depenses.length) paragraphes.push(`Dépenses. ${c.depenses.map((d) => `${dateLongue(d.date)}, ${d.lot}, ${d.libelle} : ${euros(d.montant_cents)}`).join(" ; ")}.`);
  if (c.depotsGarantieCents > 0) paragraphes.push(`Dépôts de garantie reçus sur la période : ${euros(c.depotsGarantieCents)}. Ils sont conservés et n'entrent ni dans les honoraires ni dans le reversement.`);
  return {
    titre: `Compte rendu de gestion n° ${c.numero}`, paragraphes, lignes: lignesCrg(c),
    mention: `Fait le ${dateLongue(c.faitLe)}.`, nomFichier: `crg-${c.numero}-${c.periodeDebut.slice(0, 7)}.pdf`,
  };
}
