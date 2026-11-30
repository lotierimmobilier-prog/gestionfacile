// Compte agence : on ne mélange jamais les propriétaires. Ce fichier rassemble les calculs PURS (sans accès à la base) de la vue globale de l'agence,
// du rapport d'un seul mandant, du rattachement d'une dépense et des exports. Les chiffres viennent des fonctions SQL de la migration 20261127000072
// (bilan_annuel_agence, rapport_agence) ; ici on les additionne, on les contrôle et on les met en forme.
// À VALIDER PAR UN PROFESSIONNEL : rien ici n'est un conseil fiscal ni comptable.
import { libelleCategorie, totauxDepenses, type Bilan, type BilanLot } from "./fiscal";

// --- Rattachement d'une dépense -----------------------------------------------------------------------------------------------------

export type Portee = "logement" | "immeuble" | "mandat" | "agence" | "tous";

/**
 * La valeur du menu « Dépense imputée à » : « lot:<id> », « immeuble:<id> », « mandat:<id> », « agence » (frais propres de l'agence).
 * Vide : « Tous » (comptes hors agence). Toute autre forme est rejetée : la base re-vérifie de toute façon.
 */
export function lireCible(valeur: string): { portee: Portee; cible: string | null } | null {
  const v = valeur.trim();
  if (v === "") return { portee: "tous", cible: null };
  if (v === "agence") return { portee: "agence", cible: null };
  const m = /^(lot|immeuble|mandat):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(v);
  if (!m) return null;
  return { portee: m[1] === "lot" ? "logement" : (m[1] as Portee), cible: m[2] };
}

export const MOTIFS_A_REAFFECTER: Record<string, string> = {
  tous: "Saisie pour « Tous » avant la séparation des propriétaires",
  immeuble_mixte: "Immeuble réunissant des logements de propriétaires différents",
};

// --- Rapport d'un seul mandant ------------------------------------------------------------------------------------------------------

/** Les logements d'un mandat, et eux seuls. Défense en profondeur : la base ne rend déjà que ceux-là, mais un rapport par mandant ne doit JAMAIS en contenir d'autres. */
export function lotsDuMandat(lots: BilanLot[], mandatId: string): BilanLot[] {
  return lots.filter((l) => l.mandat_id === mandatId);
}

/** Vrai si tous les logements du bilan relèvent du mandat annoncé (contrôle avant d'imprimer un rapport par mandant). */
export function bilanCloisonne(bilan: Bilan): boolean {
  if (!bilan.mandat) return true;
  return bilan.lots.every((l) => l.mandat_id === bilan.mandat!.mandat_id);
}

export type ResumeMandant = {
  nbLogements: number; loyersCents: number; chargesCents: number;
  /** Dépenses payées pour ce propriétaire : celles de ses logements (parts de mandat et d'immeuble comprises) et celles de son mandat sans logement. */
  depensesCents: number; recuperablesCents: number; proprietaireCents: number; sansLogementCents: number;
  honorairesHtCents: number; tvaCents: number; honorairesTtcCents: number; nbCrg: number;
};

export function resumerMandant(bilan: Bilan): ResumeMandant {
  const parLot = bilan.lots.map((l) => totauxDepenses(l.depenses));
  const sansLogement = Object.values(bilan.depenses_sans_logement).reduce((s, v) => s + v, 0);
  const h = bilan.honoraires ?? { nb_crg: 0, ht_cents: 0, tva_cents: 0 };
  return {
    nbLogements: bilan.lots.length,
    loyersCents: bilan.lots.reduce((s, l) => s + l.loyers_cents, 0), chargesCents: bilan.lots.reduce((s, l) => s + l.charges_cents, 0),
    depensesCents: parLot.reduce((s, d) => s + d.total, 0) + sansLogement,
    recuperablesCents: parLot.reduce((s, d) => s + d.recuperable, 0),
    proprietaireCents: parLot.reduce((s, d) => s + d.proprietaire, 0) + sansLogement,
    sansLogementCents: sansLogement,
    honorairesHtCents: h.ht_cents, tvaCents: h.tva_cents, honorairesTtcCents: h.ht_cents + h.tva_cents, nbCrg: h.nb_crg,
  };
}

// --- Vue globale de l'agence --------------------------------------------------------------------------------------------------------

export type LigneMandat = {
  mandat_id: string; numero: number; proprietaire: string; taux_honoraires: number; taux_tva: number; nb_logements: number;
  loyers_cents: number; charges_cents: number; depenses_proprietaire_cents: number;
  honoraires_ht_cents: number; tva_cents: number; nb_crg: number;
};
export type RapportAgence = {
  annee: number; mandats: LigneMandat[]; frais_agence: Record<string, number>;
  /** Logements du compte sous aucun mandat : pas des fonds de tiers, comptés à part. */
  hors_mandat: { nb_logements: number; loyers_cents: number; charges_cents: number };
  a_reaffecter: { nombre: number; montant_cents: number };
};

export type TotauxAgence = {
  /** Loyers et charges encaissés pour le compte de tiers (somme des mandats). */
  encaisseTiersCents: number; depensesProprietairesCents: number;
  honorairesHtCents: number; tvaCents: number; honorairesTtcCents: number; nbCrg: number; fraisAgenceCents: number;
};

/** Les totaux de la vue globale. Les frais propres de l'agence restent à part : ils ne se retranchent d'aucun propriétaire. */
export function totauxAgence(r: RapportAgence): TotauxAgence {
  const ht = r.mandats.reduce((s, m) => s + m.honoraires_ht_cents, 0), tva = r.mandats.reduce((s, m) => s + m.tva_cents, 0);
  return {
    encaisseTiersCents: r.mandats.reduce((s, m) => s + m.loyers_cents + m.charges_cents, 0),
    depensesProprietairesCents: r.mandats.reduce((s, m) => s + m.depenses_proprietaire_cents, 0),
    honorairesHtCents: ht, tvaCents: tva, honorairesTtcCents: ht + tva, nbCrg: r.mandats.reduce((s, m) => s + m.nb_crg, 0),
    fraisAgenceCents: Object.values(r.frais_agence).reduce((s, v) => s + v, 0),
  };
}

/**
 * Honoraires HT et TVA qu'un mandat donnerait sur un encaissement, avec les arrondis de la base (migration 7) : % hors taxes de l'encaissement
 * arrondi au centime, puis TVA sur ce montant arrondi. Sert à contrôler les chiffres affichés, pas à les produire : la source reste le CRG validé.
 */
export function honorairesTheoriques(encaisseCents: number, tauxHonoraires: number, tauxTva: number): { htCents: number; tvaCents: number; ttcCents: number } {
  const ht = Math.round(encaisseCents * tauxHonoraires / 100), tva = Math.round(ht * tauxTva / 100);
  return { htCents: ht, tvaCents: tva, ttcCents: ht + tva };
}

// --- Immeubles ----------------------------------------------------------------------------------------------------------------------

/**
 * Vrai si les logements en gestion (vacants ou loués) de l'immeuble relèvent de plusieurs propriétaires, ou d'un seul mais aussi de logements hors mandat :
 * une dépense d'immeuble ne peut pas leur être partagée. Même règle que `private.immeuble_mixte` en base (qui re-vérifie).
 */
export function immeubleMixte(lots: { immeuble_id?: string | null; mandat_id?: string | null; statut: string; est_demo?: boolean }[], immeubleId: string): boolean {
  const mandats = new Set(lots.filter((l) => l.immeuble_id === immeubleId && !l.est_demo && (l.statut === "vacant" || l.statut === "loue")).map((l) => l.mandat_id ?? "sans-mandat"));
  return mandats.size > 1;
}

// --- Exports CSV (point-virgule, virgule décimale : s'ouvre tel quel dans un tableur français) -------------------------------------------

const champ = (v: string | number | null) => { const t = String(v ?? ""); return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
const montant = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
const enCsv = (lignes: (string | number | null)[][]) => "﻿" +lignes.map((l) => l.map(champ).join(";")).join("\r\n") + "\r\n";

/** Le rapport d'un propriétaire : un logement par ligne, ses seuls loyers et dépenses, puis ses dépenses sans logement et les honoraires. */
export function mandantEnCsv(bilan: Bilan): string {
  const l: (string | number | null)[][] = [];
  const m = bilan.mandat;
  l.push(["Rapport par propriétaire", bilan.annee, m ? `Mandat n° ${m.numero}` : "", m?.proprietaire ?? ""]);
  l.push([]);
  l.push(["Logement", "Meublé", "Loyers encaissés", "Charges reçues", "Dépenses récupérables", "Dépenses à la charge du propriétaire", "Dont réparties (mandat ou immeuble)"]);
  for (const x of bilan.lots) {
    const d = totauxDepenses(x.depenses);
    l.push([x.designation, x.meuble ? "oui" : "non", montant(x.loyers_cents), montant(x.charges_cents), montant(d.recuperable), montant(d.proprietaire), montant(x.reparties_cents ?? 0)]);
  }
  for (const [code, cents] of Object.entries(bilan.depenses_sans_logement)) l.push([`Dépense du mandat sans logement : ${libelleCategorie(code)}`, "", "", "", "", montant(cents), ""]);
  const r = resumerMandant(bilan);
  l.push(["Total", "", montant(r.loyersCents), montant(r.chargesCents), montant(r.recuperablesCents), montant(r.proprietaireCents), ""]);
  l.push([]);
  l.push(["Honoraires de gestion facturés (CRG validés de l'année)", "", "", "", `HT ${montant(r.honorairesHtCents)}`, `TVA ${montant(r.tvaCents)}`, `${r.nbCrg} CRG`]);
  if (bilan.a_reaffecter && bilan.a_reaffecter.nombre > 0) {
    l.push([`${bilan.a_reaffecter.nombre} dépense(s) à réaffecter (${montant(bilan.a_reaffecter.montant_cents)}) : exclue(s) de ce rapport`]);
  }
  return enCsv(l);
}

/** La vue globale : une ligne par mandat, puis les totaux, les frais propres de l'agence et les dépenses à réaffecter. */
export function agenceEnCsv(r: RapportAgence): string {
  const t = totauxAgence(r);
  const l: (string | number | null)[][] = [];
  l.push(["Vue globale de l'agence", r.annee]);
  l.push([]);
  l.push(["Mandat", "Propriétaire", "Logements", "Loyers encaissés", "Charges reçues", "Dépenses imputées au propriétaire", "Honoraires HT (CRG validés)", "TVA sur honoraires", "CRG validés"]);
  for (const m of r.mandats) l.push([m.numero, m.proprietaire, m.nb_logements, montant(m.loyers_cents), montant(m.charges_cents), montant(m.depenses_proprietaire_cents), montant(m.honoraires_ht_cents), montant(m.tva_cents), m.nb_crg]);
  l.push(["Total pour compte de tiers", "", "", montant(t.encaisseTiersCents), "", montant(t.depensesProprietairesCents), montant(t.honorairesHtCents), montant(t.tvaCents), t.nbCrg]);
  l.push([]);
  l.push(["Frais propres de l'agence (non imputés aux propriétaires)", montant(t.fraisAgenceCents)]);
  for (const [code, cents] of Object.entries(r.frais_agence)) l.push([`  ${libelleCategorie(code)}`, montant(cents)]);
  l.push(["Dépenses à réaffecter (exclues de tous les rapports par propriétaire)", `${r.a_reaffecter.nombre}`, montant(r.a_reaffecter.montant_cents)]);
  return enCsv(l);
}
