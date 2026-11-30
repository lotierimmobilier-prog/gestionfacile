// Aide à la déclaration des revenus locatifs. Ce n'est pas un conseil fiscal : les chiffres
// préparent la déclaration, le choix du régime reste celui du bailleur.
// Seuils et abattements viennent de la table `parametres_fiscaux`, datés par année de revenus.
import { libelleCategorie } from "./depenses";

export type BilanLot = {
  lot_id: string; designation: string; meuble: boolean; loyers_cents: number; charges_cents: number; depenses: Record<string, number>;
  /** Part des dépenses saisies pour « Tous » qui a été répartie sur ce logement (déjà comprise dans `depenses`). */
  reparties_cents?: number;
  /** Compte agence : le mandat (propriétaire) du logement ; absent pour un logement hors mandat et hors compte agence. */
  mandat_id?: string | null;
};
/** Ce que `bilan_annuel_agence` ajoute au bilan d'un compte agence (migration 20261127000072) ; absent sinon. */
export type MandatBilan = { mandat_id: string; numero: number; proprietaire: string; taux_honoraires: number; taux_tva: number };
export type HonorairesBilan = { nb_crg: number; ht_cents: number; tva_cents: number };
export type Bilan = {
  annee: number; lots: BilanLot[];
  /** Compte agence : dépenses du mandat qu'aucun logement ne peut recevoir. Hors agence : dépenses saisies sans logement et irrépartissables. */
  depenses_sans_logement: Record<string, number>;
  /** Compte agence, vue globale seulement : frais propres de l'agence par catégorie (jamais imputés à un propriétaire). */
  frais_agence?: Record<string, number>;
  /** Compte agence : anciennes dépenses « Tous » (ou immeuble devenu mixte) non encore réaffectées, exclues de tous les calculs par propriétaire. */
  a_reaffecter?: { nombre: number; montant_cents: number };
  /** Compte agence, rapport d'un seul mandat : le mandat et ses honoraires facturés (CRG validés de l'année). */
  mandat?: MandatBilan | null;
  honoraires?: HonorairesBilan;
};
export type ParametreFiscal = { code: string; a_partir_de: number; valeur: number; reference: string };

/** La valeur en vigueur pour une année de revenus : la plus récente qui ne lui est pas postérieure. */
export function parametre(parametres: ParametreFiscal[], code: string, annee: number): number | null {
  const p = parametres.filter((x) => x.code === code && x.a_partir_de <= annee).sort((a, b) => b.a_partir_de - a.a_partir_de)[0];
  return p ? p.valeur : null;
}

// Lignes de la déclaration 2044 où va chaque catégorie de dépense. À valider sur le formulaire de l'année.
const LIGNES_2044: Record<string, [string, string]> = {
  gestion: ["221", "Frais d'administration et de gestion"],
  assurance: ["223", "Primes d'assurance"],
  travaux: ["224", "Dépenses de réparation, d'entretien et d'amélioration"],
  taxe_fonciere: ["227", "Taxes foncières"],
  copropriete: ["229", "Provisions pour charges de copropriété"],
  interets_emprunt: ["250", "Intérêts d'emprunt"],
  autre_deductible: ["221", "Autres frais déductibles (à ventiler)"],
};
export const RECUPERABLES = ["entretien_recuperable", "consommations_communes", "teom", "autre_recuperable"];

/** Intérêts et assurance du crédit d'un logement pour l'année du bilan, d'après son tableau d'amortissement, par identifiant de logement. */
export type CreditsAnnee = Record<string, { interetsCents: number; assuranceCents: number }>;

/**
 * Les dépenses d'un logement pour la déclaration, avec les intérêts d'emprunt tels qu'ils seront déclarés (ligne 250) :
 *  - intérêts réels saisis par l'utilisateur : ils sont gardés, rien n'est ajouté (jamais les deux) ;
 *  - sinon, si le logement a un crédit qui court dans l'année : intérêts du tableau d'amortissement + assurance de l'emprunteur ;
 *  - sinon, rien. `source` dit d'où vient le chiffre retenu.
 */
export function depensesDeclarees(l: BilanLot, credits: CreditsAnnee): { depenses: Record<string, number>; source: "saisie" | "amortissement" | null } {
  const saisis = l.depenses.interets_emprunt ?? 0, k = credits[l.lot_id];
  if (saisis > 0) return { depenses: l.depenses, source: "saisie" };
  const calcule = k ? k.interetsCents + k.assuranceCents : 0;
  if (calcule > 0) return { depenses: { ...l.depenses, interets_emprunt: calcule }, source: "amortissement" };
  return { depenses: l.depenses, source: null };
}

function libelleInterets(sources: Set<string>) {
  const base = LIGNES_2044.interets_emprunt[1];
  if (sources.has("amortissement") && sources.has("saisie")) return `${base} (tableau d'amortissement, assurance de l'emprunteur comprise, ou intérêts que vous avez saisis, selon le logement)`;
  if (sources.has("amortissement")) return `${base} (d'après votre tableau d'amortissement, assurance de l'emprunteur comprise)`;
  if (sources.has("saisie")) return `${base} (d'après les intérêts que vous avez saisis en dépenses)`;
  return base;
}

const additionner = (liste: Record<string, number>[]) =>
  liste.reduce<Record<string, number>>((s, d) => { for (const [k, v] of Object.entries(d)) s[k] = (s[k] ?? 0) + v; return s; }, {});

export type LigneDeclaration = { ligne: string; libelle: string; cents: number };
export type Foncier = {
  recettesCents: number; nbLocaux: number;
  micro: { possible: boolean; plafondCents: number; abattementPct: number; imposableCents: number };
  reel: { lignes: LigneDeclaration[]; chargesCents: number; resultatCents: number };
  /** Le régime qui donne le revenu imposable le plus bas, à titre indicatif. */
  plusFavorable: "micro" | "reel";
};

/** Location nue : micro-foncier (abattement forfaitaire) comparé au régime réel (charges réelles). */
export function calculerFoncier(bilan: Bilan, parametres: ParametreFiscal[], credits: CreditsAnnee = {}): Foncier | null {
  const lots = bilan.lots.filter((l) => !l.meuble);
  if (lots.length === 0) return null;
  const recettes = lots.reduce((s, l) => s + l.loyers_cents, 0);
  const plafond = parametre(parametres, "micro_foncier_plafond_cents", bilan.annee) ?? 0;
  const abattement = parametre(parametres, "micro_foncier_abattement_pct", bilan.annee) ?? 0;
  const forfait = parametre(parametres, "frais_gestion_forfait_cents", bilan.annee) ?? 0;
  const declarees = lots.map((l) => depensesDeclarees(l, credits));
  const depenses = additionner(declarees.map((d) => d.depenses));
  const sourcesInterets = new Set(declarees.filter((d) => (d.depenses.interets_emprunt ?? 0) > 0).map((d) => d.source ?? "saisie"));
  const lignes: LigneDeclaration[] = [];
  for (const [categorie, [ligne, libelle]] of Object.entries(LIGNES_2044)) {
    if (depenses[categorie]) lignes.push({ ligne, libelle: categorie === "interets_emprunt" ? libelleInterets(sourcesInterets) : libelle, cents: depenses[categorie] });
  }
  const loues = lots.filter((l) => l.loyers_cents > 0).length;
  if (forfait && loues) lignes.push({ ligne: "222", libelle: `Autres frais de gestion (forfait par local, ${loues} ${loues > 1 ? "locaux" : "local"})`, cents: forfait * loues });
  lignes.sort((a, b) => a.ligne.localeCompare(b.ligne));
  const charges = lignes.reduce((s, l) => s + l.cents, 0);
  const microImposable = Math.round(recettes * (100 - abattement) / 100);
  const microPossible = recettes <= plafond;
  return {
    recettesCents: recettes, nbLocaux: lots.length,
    micro: { possible: microPossible, plafondCents: plafond, abattementPct: abattement, imposableCents: microImposable },
    reel: { lignes, chargesCents: charges, resultatCents: recettes - charges },
    plusFavorable: microPossible && microImposable <= recettes - charges ? "micro" : "reel",
  };
}

export type Meuble = { recettesCents: number; nbLocaux: number; micro: { possible: boolean; plafondCents: number; abattementPct: number; imposableCents: number }; chargesCents: number };

/** Location meublée : les recettes comprennent les charges reçues. Le régime réel demande une comptabilité (amortissements). */
export function calculerMeuble(bilan: Bilan, parametres: ParametreFiscal[], credits: CreditsAnnee = {}): Meuble | null {
  const lots = bilan.lots.filter((l) => l.meuble);
  if (lots.length === 0) return null;
  const recettes = lots.reduce((s, l) => s + l.loyers_cents + l.charges_cents, 0);
  const plafond = parametre(parametres, "micro_bic_plafond_cents", bilan.annee) ?? 0;
  const abattement = parametre(parametres, "micro_bic_abattement_pct", bilan.annee) ?? 0;
  const charges = Object.entries(additionner(lots.map((l) => depensesDeclarees(l, credits).depenses))).filter(([k]) => k !== "non_deductible").reduce((s, [, v]) => s + v, 0);
  return { recettesCents: recettes, nbLocaux: lots.length, chargesCents: charges,
    micro: { possible: recettes <= plafond, plafondCents: plafond, abattementPct: abattement, imposableCents: Math.round(recettes * (100 - abattement) / 100) } };
}

/** Total des dépenses d'un logement, et la part récupérable auprès du locataire. */
export function totauxDepenses(depenses: Record<string, number>) {
  const total = Object.values(depenses).reduce((s, v) => s + v, 0);
  const recuperable = RECUPERABLES.reduce((s, k) => s + (depenses[k] ?? 0), 0);
  return { total, recuperable, proprietaire: total - recuperable };
}

const champ = (v: string | number | null) => { const t = String(v ?? ""); return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
const montant = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

export type LigneExport = { numero: number; date_ecriture: string; journal: string; compte: string; compte_libelle: string; libelle: string; piece: string | null; debit_cents: number; credit_cents: number };

/** Journal des écritures en CSV (point-virgule, virgule décimale) : s'ouvre tel quel dans un tableur français. */
export function ecrituresEnCsv(lignes: LigneExport[]): string {
  const tete = ["Numéro", "Date", "Journal", "Compte", "Intitulé du compte", "Libellé", "Pièce", "Débit", "Crédit"];
  const corps = lignes.map((l) => [l.numero, l.date_ecriture.split("-").reverse().join("/"), l.journal, l.compte, l.compte_libelle, l.libelle, l.piece, montant(l.debit_cents), montant(l.credit_cents)].map(champ).join(";"));
  return "﻿" + [tete.join(";"), ...corps].join("\r\n") + "\r\n";
}

export { libelleCategorie };
