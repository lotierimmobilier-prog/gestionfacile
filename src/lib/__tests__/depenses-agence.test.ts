import { describe, expect, it } from "vitest";
import { calculerFoncier, calculerMeuble, type Bilan, type BilanLot, type ParametreFiscal } from "../fiscal";
import {
  agenceEnCsv, bilanCloisonne, honorairesTheoriques, immeubleMixte, lireCible, lotsDuMandat, mandantEnCsv, resumerMandant, totauxAgence,
  type RapportAgence,
} from "../rapports-agence";

// Données fictives : deux propriétaires (M1 : A1 et A2 ; M2 : B1), jamais mélangés. Les centimes suivent le scénario du test SQL 99_depenses_agence.sql.
const M1 = "11111111-1111-4111-8111-111111111111", M2 = "22222222-2222-4222-8222-222222222222";
const lot = (id: string, mandat: string | null, loyers: number, depenses: Record<string, number>, meuble = false): BilanLot =>
  ({ lot_id: id, designation: id, meuble, loyers_cents: loyers, charges_cents: 0, depenses, mandat_id: mandat });
const A1 = lot("A1", M1, 50000, { travaux: 17501, taxe_fonciere: 20000 }), A2 = lot("A2", M1, 0, { travaux: 7500, taxe_fonciere: 60000 }), B1 = lot("B1", M2, 70000, { assurance: 30000 });
const global: Bilan = { annee: 2026, lots: [A1, A2, B1], depenses_sans_logement: {} };
const parametres: ParametreFiscal[] = [
  { code: "micro_foncier_plafond_cents", a_partir_de: 2020, valeur: 1500000, reference: "" }, { code: "micro_foncier_abattement_pct", a_partir_de: 2020, valeur: 30, reference: "" },
  { code: "frais_gestion_forfait_cents", a_partir_de: 2020, valeur: 2000, reference: "" },
  { code: "micro_bic_plafond_cents", a_partir_de: 2023, valeur: 7770000, reference: "" }, { code: "micro_bic_abattement_pct", a_partir_de: 2023, valeur: 50, reference: "" },
];
const mandant = (m: string, numero: number, nom: string, lots: BilanLot[], extra: Partial<Bilan> = {}): Bilan => ({
  annee: 2026, lots, depenses_sans_logement: {}, mandat: { mandat_id: m, numero, proprietaire: nom, taux_honoraires: 7, taux_tva: 20 }, ...extra,
});

describe("rattachement d'une dépense (menu « imputée à »)", () => {
  it("lit chaque forme du menu", () => {
    expect(lireCible("")).toEqual({ portee: "tous", cible: null });
    expect(lireCible("agence")).toEqual({ portee: "agence", cible: null });
    expect(lireCible(`mandat:${M1}`)).toEqual({ portee: "mandat", cible: M1 });
    expect(lireCible(`immeuble:${M2}`)).toEqual({ portee: "immeuble", cible: M2 });
    expect(lireCible(`lot:${M1}`)).toEqual({ portee: "logement", cible: M1 });
  });
  it("rejette toute autre forme, sans rien deviner", () => {
    for (const v of ["tous", "mandat:", "mandat:pas-un-id", `propriete:${M1}`, `lot:${M1}'; drop table depenses;--`, `mandat:${M1}x`]) expect(lireCible(v), v).toBeNull();
  });
});

describe("immeuble de plusieurs propriétaires", () => {
  const lots = [
    { immeuble_id: "i1", mandat_id: M1, statut: "loue" }, { immeuble_id: "i1", mandat_id: M1, statut: "vacant" },
    { immeuble_id: "i2", mandat_id: M1, statut: "loue" }, { immeuble_id: "i2", mandat_id: M2, statut: "loue" },
    { immeuble_id: "i3", mandat_id: M1, statut: "loue" }, { immeuble_id: "i3", mandat_id: null, statut: "vacant" },
    { immeuble_id: "i4", mandat_id: M1, statut: "loue" }, { immeuble_id: "i4", mandat_id: M2, statut: "vendu" },
    { immeuble_id: "i5", mandat_id: M1, statut: "loue", est_demo: true }, { immeuble_id: "i5", mandat_id: M2, statut: "loue" },
  ];
  it("un seul propriétaire : admis", () => expect(immeubleMixte(lots, "i1")).toBe(false));
  it("deux propriétaires : refusé", () => expect(immeubleMixte(lots, "i2")).toBe(true));
  it("un logement sous mandat et un hors mandat : refusé", () => expect(immeubleMixte(lots, "i3")).toBe(true));
  it("un logement vendu ou d'exemple ne compte pas", () => { expect(immeubleMixte(lots, "i4")).toBe(false); expect(immeubleMixte(lots, "i5")).toBe(false); });
  it("un immeuble inconnu n'est pas mixte", () => expect(immeubleMixte(lots, "inconnu")).toBe(false));
});

describe("rapport par mandant : jamais un logement d'un autre propriétaire", () => {
  it("sépare les logements des deux mandats", () => {
    expect(lotsDuMandat(global.lots, M1).map((l) => l.lot_id)).toEqual(["A1", "A2"]);
    expect(lotsDuMandat(global.lots, M2).map((l) => l.lot_id)).toEqual(["B1"]);
    expect(lotsDuMandat(global.lots, "autre")).toEqual([]);
  });
  it("contrôle qu'un bilan de mandat est cloisonné", () => {
    expect(bilanCloisonne(mandant(M1, 1, "Paul Dupont", [A1, A2]))).toBe(true);
    expect(bilanCloisonne(mandant(M1, 1, "Paul Dupont", [A1, B1]))).toBe(false);
    expect(bilanCloisonne(mandant(M1, 1, "Paul Dupont", [A1, lot("H", null, 0, {})]))).toBe(false);
    expect(bilanCloisonne(global)).toBe(true);
  });
  it("totalise les loyers et les dépenses de ses seuls logements (parts de mandat et d'immeuble comprises)", () => {
    const r = resumerMandant(mandant(M1, 1, "Paul Dupont", [A1, A2]));
    expect(r.nbLogements).toBe(2);
    expect(r.loyersCents).toBe(50000);
    expect(r.depensesCents).toBe(105001); // 15 000 + 80 000 + 10 001
    expect(r.proprietaireCents).toBe(105001);
    expect(resumerMandant(mandant(M2, 2, "Marie Martin", [B1])).depensesCents).toBe(30000);
  });
  it("sépare le récupérable de ce qui reste à la charge du propriétaire", () => {
    const r = resumerMandant(mandant(M2, 2, "Marie Martin", [lot("B1", M2, 70000, { assurance: 30000, teom: 5000 })]));
    expect([r.depensesCents, r.recuperablesCents, r.proprietaireCents]).toEqual([35000, 5000, 30000]);
  });
  it("compte les dépenses du mandat sans logement dans ce que supporte le propriétaire, pas dans les logements", () => {
    const r = resumerMandant(mandant(M1, 1, "Paul Dupont", [A1], { depenses_sans_logement: { autre_deductible: 7000 } }));
    expect([r.sansLogementCents, r.proprietaireCents, r.depensesCents]).toEqual([7000, 44501, 44501]); // A1 : 17 501 + 20 000, puis les 7 000 du mandat
  });
  it("la déclaration d'un propriétaire ne contient que ses loyers et ses dépenses", () => {
    const f1 = calculerFoncier(mandant(M1, 1, "Paul Dupont", [A1, A2]), parametres)!, f2 = calculerFoncier(mandant(M2, 2, "Marie Martin", [B1]), parametres)!;
    expect(f1.recettesCents).toBe(50000);
    expect(f2.recettesCents).toBe(70000);
    expect(f1.nbLocaux).toBe(2);
    expect(f2.nbLocaux).toBe(1);
    // 2044 : travaux 224 et taxes foncières 227 de M1 seulement ; l'assurance de M2 n'y figure pas.
    expect(f1.reel.lignes.find((l) => l.ligne === "224")?.cents).toBe(25001);
    expect(f1.reel.lignes.find((l) => l.ligne === "227")?.cents).toBe(80000);
    expect(f1.reel.lignes.find((l) => l.ligne === "223")).toBeUndefined();
    expect(f2.reel.lignes.find((l) => l.ligne === "223")?.cents).toBe(30000);
    expect(f2.reel.lignes.find((l) => l.ligne === "227")).toBeUndefined();
    // Un seul local loué chez M1 (A2 n'a pas de loyer) : le forfait de gestion n'est compté qu'une fois.
    expect(f1.reel.lignes.find((l) => l.ligne === "222")?.cents).toBe(2000);
  });
  it("le BIC meublé d'un propriétaire ne contient que ses logements meublés", () => {
    const m = calculerMeuble(mandant(M2, 2, "Marie Martin", [lot("B1", M2, 70000, { assurance: 30000, non_deductible: 999 }, true)]), parametres)!;
    expect(m.recettesCents).toBe(70000);
    expect(m.chargesCents).toBe(30000);
    expect(m.micro.imposableCents).toBe(35000);
    expect(calculerMeuble(mandant(M1, 1, "Paul Dupont", [A1, A2]), parametres)).toBeNull();
  });
});

describe("honoraires HT et TVA", () => {
  it("reprend les arrondis de la base (cas du test SQL des CRG)", () => {
    expect(honorairesTheoriques(15000, 7, 20)).toEqual({ htCents: 1050, tvaCents: 210, ttcCents: 1260 });
    expect(honorairesTheoriques(136000, 7, 20)).toEqual({ htCents: 9520, tvaCents: 1904, ttcCents: 11424 });
    expect(honorairesTheoriques(50000, 7, 20)).toEqual({ htCents: 3500, tvaCents: 700, ttcCents: 4200 });
  });
  it("arrondit au centime, la TVA se calculant sur le montant arrondi", () => {
    expect(honorairesTheoriques(10001, 7, 20)).toEqual({ htCents: 700, tvaCents: 140, ttcCents: 840 });
    expect(honorairesTheoriques(333, 5.5, 20)).toEqual({ htCents: 18, tvaCents: 4, ttcCents: 22 });
  });
  it("zéro encaissement, zéro honoraire", () => expect(honorairesTheoriques(0, 7, 20)).toEqual({ htCents: 0, tvaCents: 0, ttcCents: 0 }));
  it("les honoraires d'un mandat viennent des CRG validés du bilan", () => {
    const r = resumerMandant(mandant(M1, 1, "Paul Dupont", [A1], { honoraires: { nb_crg: 2, ht_cents: 3500, tva_cents: 700 } }));
    expect([r.honorairesHtCents, r.tvaCents, r.honorairesTtcCents, r.nbCrg]).toEqual([3500, 700, 4200, 2]);
    const sans = resumerMandant(mandant(M1, 1, "Paul Dupont", [A1]));
    expect([sans.honorairesHtCents, sans.tvaCents, sans.nbCrg]).toEqual([0, 0, 0]);
  });
});

describe("vue globale de l'agence", () => {
  const ligne = (m: string, numero: number, nom: string, loyers: number, charges: number, dep: number, ht: number, tva: number, nb: number) => ({
    mandat_id: m, numero, proprietaire: nom, taux_honoraires: 7, taux_tva: 20, nb_logements: 1,
    loyers_cents: loyers, charges_cents: charges, depenses_proprietaire_cents: dep, honoraires_ht_cents: ht, tva_cents: tva, nb_crg: nb,
  });
  const rapport: RapportAgence = {
    annee: 2026,
    mandats: [ligne(M1, 1, "Paul Dupont", 50000, 0, 105001, 3500, 700, 1), ligne(M2, 2, "Marie Martin", 70000, 6000, 30000, 0, 0, 0)],
    frais_agence: { gestion: 5000, assurance: 1200 }, hors_mandat: { nb_logements: 1, loyers_cents: 90000, charges_cents: 0 },
    a_reaffecter: { nombre: 1, montant_cents: 80000 },
  };
  it("additionne les mandats seulement : loyers de tiers, dépenses, honoraires HT, TVA, TTC", () => {
    expect(totauxAgence(rapport)).toEqual({
      encaisseTiersCents: 126000, depensesProprietairesCents: 135001, honorairesHtCents: 3500, tvaCents: 700, honorairesTtcCents: 4200, nbCrg: 1, fraisAgenceCents: 6200,
    });
  });
  it("ne compte ni les logements hors mandat ni les dépenses à réaffecter dans les fonds de tiers", () => {
    const t = totauxAgence(rapport);
    expect(t.encaisseTiersCents).toBe(126000); // sans les 900 € du logement hors mandat
    expect(t.depensesProprietairesCents).not.toBe(135001 + 80000);
  });
  it("les frais propres de l'agence restent à part des dépenses des propriétaires", () => expect(totauxAgence(rapport).depensesProprietairesCents).toBe(135001));
  it("une agence sans mandat n'a rien encaissé pour des tiers", () => {
    expect(totauxAgence({ ...rapport, mandats: [], frais_agence: {} })).toEqual({ encaisseTiersCents: 0, depensesProprietairesCents: 0, honorairesHtCents: 0, tvaCents: 0, honorairesTtcCents: 0, nbCrg: 0, fraisAgenceCents: 0 });
  });
  it("le tableur de la vue globale est en points-virgules, virgule décimale, avec les frais d'agence et les dépenses à réaffecter", () => {
    const csv = agenceEnCsv(rapport);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("1;Paul Dupont;1;500,00;0,00;1050,01;35,00;7,00;1");
    expect(csv).toContain("Total pour compte de tiers;;;1260,00;;1350,01;35,00;7,00;1");
    expect(csv).toContain("Frais propres de l'agence (non imputés aux propriétaires);62,00");
    expect(csv).toContain("Dépenses à réaffecter (exclues de tous les rapports par propriétaire);1;800,00");
  });
});

describe("export du rapport d'un propriétaire", () => {
  it("ne contient que ses logements, ses totaux et ses honoraires, et signale les dépenses à réaffecter", () => {
    const csv = mandantEnCsv(mandant(M2, 2, "Marie Martin", [B1], { honoraires: { nb_crg: 1, ht_cents: 3500, tva_cents: 700 }, a_reaffecter: { nombre: 2, montant_cents: 90000 } }));
    expect(csv).toContain("Rapport par propriétaire;2026;Mandat n° 2;Marie Martin");
    expect(csv).toContain("B1;non;700,00;0,00;0,00;300,00;0,00");
    expect(csv).not.toContain("A1");
    expect(csv).toContain("Total;;700,00;0,00;0,00;300,00");
    expect(csv).toContain("HT 35,00;TVA 7,00;1 CRG");
    expect(csv).toContain("2 dépense(s) à réaffecter (900,00)");
  });
  it("met entre guillemets un nom contenant un point-virgule", () => {
    const csv = mandantEnCsv(mandant(M1, 1, "Dupont; Fils", [lot("Studio \"Lilas\"", M1, 0, {})]));
    expect(csv).toContain('"Dupont; Fils"');
    expect(csv).toContain('"Studio ""Lilas"""');
  });
});

describe("récapitulatif PDF d'un propriétaire", () => {
  it("s'édite pour un mandat, avec ses honoraires, sans erreur", async () => {
    const { composerRecapitulatif, recapitulatifEnPdf } = await import("../recapitulatif");
    const recap = composerRecapitulatif(mandant(M1, 1, "Paul Dupont", [A1, A2]), parametres, { nom: "Paul Dupont", adresse: "12 rue des Lilas, 69003 Lyon" });
    recap.mandat = { numero: 1, agence: "Agence Exemple", honorairesHtCents: 3500, tvaCents: 700, nbCrg: 1, aReaffecter: 2 };
    const pdf = await recapitulatifEnPdf(recap, undefined, "2026-11-30");
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
    expect(recap.loyersCents).toBe(50000);
    expect(recap.logements.map((l) => l.designation)).toEqual(["A1", "A2"]);
  });
});
