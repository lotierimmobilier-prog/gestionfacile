// Compte rendu de gestion : le relevé que l'agence remet au propriétaire mandant.
// Il se calcule sur les sommes encaissées pendant la période, dépôts de garantie exclus.
// La base des honoraires est une clause du mandat : « loyer charges comprises » (calcul d'origine) ou « loyer hors charges ».
// Rien ici n'est un avis juridique : l'agence reste responsable des clauses de ses mandats.
import { euros } from "./argent";
import { dateLongue, periodeLisible } from "./dates";
import type { Courrier } from "./revision";

export type BaseHonoraires = "charges_comprises" | "hors_charges";
export type DetenteurDepot = "agence" | "proprietaire";

export const BASES_HONORAIRES: { code: BaseHonoraires; libelle: string; aide: string }[] = [
  { code: "charges_comprises", libelle: "Loyer charges comprises", aide: "Les honoraires se calculent sur tout ce qui est encaissé : loyer et charges." },
  { code: "hors_charges", libelle: "Loyer hors charges", aide: "Les honoraires se calculent sur la seule part de loyer de chaque encaissement ; les charges en sont exclues." },
];
export const DETENTEURS_DEPOT: { code: DetenteurDepot; libelle: string }[] = [
  { code: "agence", libelle: "L'agence" },
  { code: "proprietaire", libelle: "Le propriétaire" },
];
export const libelleBase = (b: BaseHonoraires | null | undefined) => (b === "hors_charges" ? "loyer hors charges" : "loyer charges comprises");
export const libelleDetenteur = (d: DetenteurDepot | null | undefined) =>
  d === "agence" ? "conservé par l'agence" : d === "proprietaire" ? "conservé par le propriétaire" : "détenteur non précisé";

/** Une période de loyer réglée (en tout ou partie) par un encaissement : l'imputation « plus ancien dû d'abord » faite par la base. */
export type Imputation = { nature: "loyer" | "regularisation"; periode_debut: string; periode_fin: string; montant_cents: number; solde: boolean };
export type Encaissement = {
  date: string; lot: string; locataire: string | null; montant_cents: number;
  loyer_cents?: number; charges_cents?: number; imputations?: Imputation[]; avance_cents?: number;
};
export type DepotRecu = { date: string; lot: string; locataire: string | null; montant_cents: number };
export type DetailCrg = {
  encaissements: Encaissement[];
  depenses: { date: string; lot: string; libelle: string; montant_cents: number }[];
  depots_garantie?: DepotRecu[];
};
export type Crg = {
  id: string; mandat_id: string; numero: number; periode_debut: string; periode_fin: string;
  encaisse_cents: number; depots_garantie_cents: number; assiette_cents?: number; honoraires_ht_cents: number; tva_cents: number;
  depenses_cents: number; gli_cents: number; net_cents: number; reversement_cents: number; statut: "valide" | "annule";
  base_honoraires?: BaseHonoraires; depot_garantie_detenteur?: DetenteurDepot | null;
  detail: DetailCrg & { taux_honoraires: number; taux_tva: number; base_honoraires?: BaseHonoraires; depot_garantie_detenteur?: DetenteurDepot | null };
};
export type SimulationCrg = DetailCrg & {
  encaisse_cents: number; depots_garantie_cents: number; assiette_cents?: number; honoraires_ht_cents: number; tva_cents: number;
  depenses_cents: number; gli_cents: number; net_cents: number; reversement_cents: number; taux_honoraires: number; taux_tva: number;
  base_honoraires?: BaseHonoraires; depot_garantie_detenteur?: DetenteurDepot | null; loyer_encaisse_cents?: number; charges_encaissees_cents?: number;
};

export const taux = (t: number) => String(Number(t)).replace(".", ",");

/** Honoraires HT et TVA d'un encaissement, selon la base du mandat. Mêmes arrondis que la base (au centime, demi vers le haut). */
export function honorairesDe(d: { base: BaseHonoraires; encaisseCents: number; loyerCents: number; tauxHonoraires: number; tauxTva: number }) {
  const assietteCents = d.base === "hors_charges" ? d.loyerCents : d.encaisseCents;
  const htCents = Math.round((assietteCents * d.tauxHonoraires) / 100);
  const tvaCents = Math.round((htCents * d.tauxTva) / 100);
  return { assietteCents, htCents, tvaCents };
}

/** Pour aider à choisir : ce que donne chaque base sur un loyer de 800 € avec 60 € de charges encaissés (taux du mandat, TVA à 20 %). */
export function exempleBase(base: BaseHonoraires, tauxHonoraires: number): string {
  const h = honorairesDe({ base, encaisseCents: 86000, loyerCents: 80000, tauxHonoraires, tauxTva: 20 });
  return `Exemple : pour 800,00 € de loyer et 60,00 € de charges encaissés, honoraires de ${euros(h.htCents)} HT.`;
}

const nomPeriode = (i: Imputation) => (i.nature === "regularisation" ? "la régularisation de charges" : periodeLisible(i.periode_debut, i.periode_fin));
const enumeration = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} et ${parts.at(-1)}` : (parts[0] ?? ""));

/**
 * « réglant septembre 2024 » : la ou les périodes qu'un encaissement règle, d'après l'imputation « plus ancien dû d'abord ».
 * Un règlement partiel ou sur plusieurs périodes porte ses montants ; ce qui dépasse tous les loyers appelés est une avance.
 * Rien pour un CRG établi avant ce détail (pas d'imputation enregistrée) : on ne devine pas.
 */
export function libelleReglement(imputations: Imputation[] | undefined, avanceCents = 0): string {
  if (!imputations) return "";
  const simple = imputations.length === 1 && imputations[0].solde && avanceCents <= 0;
  if (simple) return `réglant ${nomPeriode(imputations[0])}`;
  const parts = imputations.map((i) => `${nomPeriode(i)}${i.solde ? "" : " en partie"} (${euros(i.montant_cents)})`);
  if (avanceCents > 0) parts.push(`${euros(avanceCents)} d'avance sur les loyers à venir`);
  if (!parts.length) return "";
  return imputations.length ? `réglant ${enumeration(parts)}` : `versé d'avance sur les loyers à venir (${euros(avanceCents)})`;
}

/** La ligne d'un encaissement, pour l'écran et le PDF : date, logement, locataire, montant, et la période réglée. */
export function ligneEncaissement(e: Encaissement, base: BaseHonoraires = "charges_comprises"): string {
  const qui = `${e.lot}${e.locataire ? `, ${e.locataire}` : ""}`;
  const repartition = base === "hors_charges" && e.loyer_cents !== undefined && e.charges_cents !== undefined && e.charges_cents > 0
    ? ` (loyer ${euros(e.loyer_cents)}, charges ${euros(e.charges_cents)})` : "";
  const regle = libelleReglement(e.imputations, e.avance_cents ?? 0);
  return `Paiement du ${dateLongue(e.date)}, ${qui} : ${euros(e.montant_cents)}${repartition}${regle ? `, ${regle}` : ""}`;
}

/** Les dépôts de garantie reçus sur la période, à part : qui les conserve, et pourquoi ils ne comptent ni dans les honoraires ni dans le reversement. */
export function paragrapheDepots(depots: DepotRecu[] | undefined, totalCents: number, detenteur: DetenteurDepot | null | undefined): string | null {
  if (totalCents <= 0) return null;
  const detail = depots?.length
    ? ` (${depots.map((d) => `${dateLongue(d.date)}, ${d.lot}${d.locataire ? `, ${d.locataire}` : ""} : ${euros(d.montant_cents)}`).join(" ; ")})`
    : "";
  const qui = detenteur ? `Dépôt de garantie ${libelleDetenteur(detenteur)}.` : "Le détenteur du dépôt de garantie n'est pas précisé au mandat.";
  return `Dépôts de garantie reçus sur la période : ${euros(totalCents)}${detail}. ${qui} Ils n'entrent ni dans la base des honoraires, ni dans les encaissements de loyer, ni dans le reversement.`;
}

/** Les lignes chiffrées du compte rendu, communes à l'écran et au PDF. */
export function lignesCrg(c: { encaisseCents: number; honorairesHtCents: number; tvaCents: number; depensesCents: number; netCents: number;
  tauxHonoraires: number; tauxTva: number; gliCents?: number; base?: BaseHonoraires; assietteCents?: number }): [string, string][] {
  const gli: [string, string][] = c.gliCents ? [["Garantie des loyers impayés", euros(-c.gliCents)]] : [];
  // La base n'a sa ligne que si elle diffère de l'encaissé : un mandat « charges comprises » garde le relevé d'origine.
  const base: [string, string][] = c.base === "hors_charges" ? [["Base des honoraires (hors charges)", euros(c.assietteCents ?? 0)]] : [];
  return [
    ["Loyers et charges encaissés", euros(c.encaisseCents)],
    ...base,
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
  base?: BaseHonoraires; assietteCents?: number; depotDetenteur?: DetenteurDepot | null;
}): Courrier {
  const periode = periodeLisible(c.periodeDebut, c.periodeFin);
  const base = c.base ?? "charges_comprises";
  const paragraphes = [
    `${c.proprietaire},`,
    `Mandat n° ${c.mandatNumero}. Voici le compte rendu de notre gestion pour la période ${periode.startsWith("du ") ? periode : `: ${periode}`}.`,
    `Honoraires : ${taux(c.tauxHonoraires)} % HT ${base === "hors_charges" ? "du loyer hors charges encaissé (charges exclues)" : "des loyers et charges encaissés"}, dépôts de garantie exclus.`,
  ];
  if (c.encaissements.length) {
    paragraphes.push("Encaissements de la période, avec la période de loyer réglée :");
    for (const e of c.encaissements) paragraphes.push(`- ${ligneEncaissement(e, base)}.`);
  } else paragraphes.push("Aucun encaissement sur la période.");
  if (c.depenses.length) paragraphes.push(`Dépenses. ${c.depenses.map((d) => `${dateLongue(d.date)}, ${d.lot}, ${d.libelle} : ${euros(d.montant_cents)}`).join(" ; ")}.`);
  const depots = paragrapheDepots(c.depots_garantie, c.depotsGarantieCents, c.depotDetenteur);
  if (depots) paragraphes.push(depots);
  return {
    titre: `Compte rendu de gestion n° ${c.numero}`, paragraphes, lignes: lignesCrg({ ...c, base, assietteCents: c.assietteCents ?? c.encaisseCents }),
    mention: `Fait le ${dateLongue(c.faitLe)}.`, nomFichier: `crg-${c.numero}-${c.periodeDebut.slice(0, 7)}.pdf`,
  };
}
