// Aide à la déclaration des revenus locatifs. Ce n'est pas un conseil fiscal : les chiffres
// préparent la déclaration, le choix du régime reste celui du bailleur.
// Seuils et abattements viennent de la table `parametres_fiscaux`, datés par année de revenus.
import { libelleCategorie } from "./depenses";

export type BilanLot = { lot_id: string; designation: string; meuble: boolean; loyers_cents: number; charges_cents: number; depenses: Record<string, number> };
export type Bilan = { annee: number; lots: BilanLot[]; depenses_sans_logement: Record<string, number> };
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
export function calculerFoncier(bilan: Bilan, parametres: ParametreFiscal[]): Foncier | null {
  const lots = bilan.lots.filter((l) => !l.meuble);
  if (lots.length === 0) return null;
  const recettes = lots.reduce((s, l) => s + l.loyers_cents, 0);
  const plafond = parametre(parametres, "micro_foncier_plafond_cents", bilan.annee) ?? 0;
  const abattement = parametre(parametres, "micro_foncier_abattement_pct", bilan.annee) ?? 0;
  const forfait = parametre(parametres, "frais_gestion_forfait_cents", bilan.annee) ?? 0;
  const depenses = additionner(lots.map((l) => l.depenses));
  const lignes: LigneDeclaration[] = [];
  for (const [categorie, [ligne, libelle]] of Object.entries(LIGNES_2044)) {
    if (depenses[categorie]) lignes.push({ ligne, libelle, cents: depenses[categorie] });
  }
  const loues = lots.filter((l) => l.loyers_cents > 0).length;
  if (forfait && loues) lignes.push({ ligne: "222", libelle: `Autres frais de gestion (forfait par local, ${loues} local${loues > 1 ? "aux" : ""})`, cents: forfait * loues });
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
export function calculerMeuble(bilan: Bilan, parametres: ParametreFiscal[]): Meuble | null {
  const lots = bilan.lots.filter((l) => l.meuble);
  if (lots.length === 0) return null;
  const recettes = lots.reduce((s, l) => s + l.loyers_cents + l.charges_cents, 0);
  const plafond = parametre(parametres, "micro_bic_plafond_cents", bilan.annee) ?? 0;
  const abattement = parametre(parametres, "micro_bic_abattement_pct", bilan.annee) ?? 0;
  const charges = Object.entries(additionner(lots.map((l) => l.depenses))).filter(([k]) => k !== "non_deductible").reduce((s, [, v]) => s + v, 0);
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
