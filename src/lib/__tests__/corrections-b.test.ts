// Corrections de la campagne de tests du 30/11/2026 (lot B) : intérêts d'emprunt, dépenses « Tous », rentabilité annualisée, pluriel, logements sortis de gestion, offre Plus.
// Données fictives. La répartition des dépenses « Tous » (SQL) est vérifiée dans supabase/tests/99_depenses_tous.sql.
import { describe, expect, it } from "vitest";
import { creditDeLAnnee } from "../credit";
import { calculerFoncier, calculerMeuble, depensesDeclarees, type Bilan, type BilanLot, type ParametreFiscal } from "../fiscal";
import { composerRecapitulatif } from "../recapitulatif";
import { calculerRentabilite, depensesDuMois, dureeLisible, joursLoues } from "../rentabilite";
import { estActif, lotsASaisir } from "../lots-actifs";
import { logementsMinimumPayant, prixPourLogements } from "../tarifs";

const P: ParametreFiscal[] = [
  { code: "micro_foncier_plafond_cents", a_partir_de: 2020, valeur: 1500000, reference: "" },
  { code: "micro_foncier_abattement_pct", a_partir_de: 2020, valeur: 30, reference: "" },
  { code: "frais_gestion_forfait_cents", a_partir_de: 2020, valeur: 2000, reference: "" },
];
const lot = (id: string, o: Partial<BilanLot> = {}): BilanLot => ({ lot_id: id, designation: `Logement ${id}`, meuble: false, loyers_cents: 720000, charges_cents: 0, depenses: {}, ...o });
const bilan = (lots: BilanLot[]): Bilan => ({ annee: 2026, lots, depenses_sans_logement: {} });

// Crédit fictif : 50 000 € à 4 % sur 20 ans, première mensualité le 1er novembre 2026, assurance 25 € par mois.
const CREDIT = { capitalCents: 5000000, tauxBp: 400, dureeMois: 240, dateDebut: "2026-11-01", assuranceMensuelleCents: 2500 };

describe("point 4 : intérêts d'emprunt comptés une seule fois", () => {
  it("le cash-flow ne retire pas deux fois les intérêts d'un logement qui a un crédit", () => {
    const depenses = [
      { date_paiement: "2026-11-10", montant_cents: 150000, lot_id: "t2", categorie: "interets_emprunt" },
      { date_paiement: "2026-11-12", montant_cents: 1000, lot_id: "t2", categorie: "assurance" },
    ];
    const avecCredit = depensesDuMois(depenses, "2026-11", new Set(["t2"]));
    expect(avecCredit.totalCents).toBe(1000);
    expect(avecCredit.interetsIgnoresCents).toBe(150000);
    // Sans crédit renseigné, les intérêts saisis restent une dépense comme une autre.
    expect(depensesDuMois(depenses, "2026-11", new Set()).totalCents).toBe(151000);
    // Les intérêts d'un autre logement (sans crédit) ne sont pas touchés.
    expect(depensesDuMois(depenses, "2026-11", new Set(["autre"])).totalCents).toBe(151000);
    // Un autre mois, ou un autre logement que celui choisi, n'entre pas.
    expect(depensesDuMois(depenses, "2026-10", new Set(["t2"])).totalCents).toBe(0);
    expect(depensesDuMois(depenses, "2026-11", new Set(["t2"]), (id) => id === "autre").totalCents).toBe(0);
  });

  it("ligne 250 : intérêts du tableau d'amortissement + assurance, avec la source", () => {
    const an = creditDeLAnnee(CREDIT, 2026);
    // Novembre et décembre 2026 : deux mensualités ; intérêts du premier mois = 50 000 × 4 % ÷ 12 = 166,67 €.
    expect(an.assuranceCents).toBe(5000);
    expect(an.interetsCents).toBeGreaterThan(33000);
    expect(an.interetsCents).toBeLessThan(33400);
    const f = calculerFoncier(bilan([lot("t2")]), P, { t2: an })!;
    const ligne = f.reel.lignes.find((l) => l.ligne === "250")!;
    expect(ligne.cents).toBe(an.interetsCents + an.assuranceCents);
    expect(ligne.libelle).toContain("tableau d'amortissement");
    expect(ligne.libelle).toContain("assurance");
  });

  it("des intérêts réels saisis priment : on n'additionne jamais les deux", () => {
    const an = creditDeLAnnee(CREDIT, 2026);
    const f = calculerFoncier(bilan([lot("t2", { depenses: { interets_emprunt: 150000 } })]), P, { t2: an })!;
    const ligne = f.reel.lignes.find((l) => l.ligne === "250")!;
    expect(ligne.cents).toBe(150000);
    expect(ligne.libelle).toContain("saisi");
    expect(depensesDeclarees(lot("t2", { depenses: { interets_emprunt: 150000 } }), { t2: an }).source).toBe("saisie");
  });

  it("deux logements : l'un au tableau d'amortissement, l'autre aux intérêts saisis, chacun une fois", () => {
    const an = creditDeLAnnee(CREDIT, 2026);
    const f = calculerFoncier(bilan([lot("a"), lot("b", { depenses: { interets_emprunt: 40000 } })]), P, { a: an })!;
    expect(f.reel.lignes.find((l) => l.ligne === "250")!.cents).toBe(an.interetsCents + an.assuranceCents + 40000);
  });

  it("un crédit qui ne court pas dans l'année ne change rien", () => {
    const an = creditDeLAnnee({ ...CREDIT, dateDebut: "2027-02-01" }, 2026);
    expect(an).toEqual({ interetsCents: 0, assuranceCents: 0 });
    expect(calculerFoncier(bilan([lot("t2")]), P, { t2: an })!.reel.lignes.find((l) => l.ligne === "250")).toBeUndefined();
  });

  it("la location meublée suit la même règle", () => {
    const an = creditDeLAnnee(CREDIT, 2026);
    const m = calculerMeuble(bilan([lot("m", { meuble: true, depenses: { interets_emprunt: 150000 } })]), P, { m: an })!;
    expect(m.chargesCents).toBe(150000);
    const sans = calculerMeuble(bilan([lot("m", { meuble: true })]), P, { m: an })!;
    expect(sans.chargesCents).toBe(an.interetsCents + an.assuranceCents);
  });
});

describe("point 5 : dépenses « Tous » réparties", () => {
  it("la part répartie entre dans la ligne 227 comme une dépense du logement", () => {
    // Après répartition (SQL), chaque logement porte sa part de la taxe foncière de 800 € : 400 € chacun.
    const f = calculerFoncier(bilan([lot("a", { depenses: { taxe_fonciere: 40000 }, reparties_cents: 40000 }), lot("b", { depenses: { taxe_fonciere: 40000 }, reparties_cents: 40000 })]), P)!;
    expect(f.reel.lignes.find((l) => l.ligne === "227")!.cents).toBe(80000);
  });
  it("le récapitulatif PDF indique la part répartie", () => {
    const r = composerRecapitulatif(bilan([lot("a", { depenses: { taxe_fonciere: 40000 }, reparties_cents: 40000 }), lot("b", { depenses: { taxe_fonciere: 40000 }, reparties_cents: 40000 })]), P, { nom: "Test", adresse: "" });
    expect(r.repartiesCents).toBe(80000);
    expect(r.depensesCents).toBe(80000);
    expect(r.sansLogement).toEqual([]);
  });
});

describe("point 12 : rentabilité annualisée", () => {
  const prix = 6000000; // 60 000 €
  it("un logement loué depuis deux jours précise la durée et donne le rendement annuel du bail", () => {
    const r = calculerRentabilite({ prixAchatCents: prix, loyersCents: 60000, depensesProprietaireCents: 0, baux: [{ date_debut: "2026-11-29", date_fin: null, loyer_cents: 60000 }], annee: 2026, aujourdhui: "2026-11-30" })!;
    expect(r.joursLoues).toBe(2);
    expect(r.precision).toBe("sur moins d'un mois de location");
    expect(r.bruteDixiemes).toBe(10);
    expect(r.bruteAnnualiseeDixiemes).toBe(120); // 600 € × 12 ÷ 60 000 € = 12 %
  });
  it("sur plusieurs mois, le nombre de mois est dit", () => {
    const r = calculerRentabilite({ prixAchatCents: prix, loyersCents: 420000, depensesProprietaireCents: 0, baux: [{ date_debut: "2026-05-01", date_fin: null, loyer_cents: 60000 }], annee: 2026, aujourdhui: "2026-11-30" })!;
    expect(r.precision).toBe("sur 7 mois de location");
  });
  it("une année complète n'a ni précision ni annualisation : le chiffre est déjà annuel", () => {
    const r = calculerRentabilite({ prixAchatCents: prix, loyersCents: 720000, depensesProprietaireCents: 0, baux: [{ date_debut: "2024-01-01", date_fin: null, loyer_cents: 60000 }], annee: 2025, aujourdhui: "2026-11-30" })!;
    expect(r.joursLoues).toBe(365);
    expect(r.precision).toBeUndefined();
    expect(r.bruteAnnualiseeDixiemes).toBeUndefined();
  });
  it("sans bail connu, le calcul d'origine est inchangé", () => {
    expect(calculerRentabilite({ prixAchatCents: 16000000, loyersCents: 720000, depensesProprietaireCents: 135000 })).toEqual({ bruteDixiemes: 45, netteDixiemes: 37 });
  });
  it("les jours loués ne sont comptés qu'une fois quand deux baux se chevauchent, et s'arrêtent à la fin de l'année", () => {
    expect(joursLoues([{ date_debut: "2026-01-01", date_fin: "2026-01-31", loyer_cents: 1 }, { date_debut: "2026-01-20", date_fin: "2026-02-10", loyer_cents: 1 }], 2026, "2026-12-31")).toBe(41);
    expect(joursLoues([{ date_debut: "2024-06-01", date_fin: null, loyer_cents: 1 }], 2025, "2026-11-30")).toBe(365);
    expect(joursLoues([{ date_debut: "2027-01-01", date_fin: null, loyer_cents: 1 }], 2026, "2026-11-30")).toBe(0);
  });
  it("la durée se lit en mois", () => {
    expect(dureeLisible(2)).toBe("moins d'un mois");
    expect(dureeLisible(31)).toBe("1 mois");
    expect(dureeLisible(214)).toBe("7 mois");
  });
});

describe("point 13 : « local » au singulier, « locaux » au pluriel", () => {
  const ligne222 = (n: number) => calculerFoncier(bilan(Array.from({ length: n }, (_, i) => lot(String(i)))), P)!.reel.lignes.find((l) => l.ligne === "222")!.libelle;
  it("1 local", () => expect(ligne222(1)).toContain("1 local)"));
  it("2 locaux", () => { expect(ligne222(2)).toContain("2 locaux"); expect(ligne222(2)).not.toContain("localaux"); });
  it("5 locaux", () => expect(ligne222(5)).toContain("5 locaux"));
});

describe("point 19 : logements vendus ou sortis de gestion", () => {
  const lots = [{ id: "a", statut: "loue" }, { id: "b", statut: "vacant" }, { id: "c", statut: "vendu" }, { id: "d", statut: "perdu" }];
  it("ne sont plus proposés dans les menus de saisie", () => {
    expect(lotsASaisir(lots).map((l) => l.id)).toEqual(["a", "b"]);
    expect(estActif("vendu")).toBe(false);
    expect(estActif("perdu")).toBe(false);
  });
  it("un logement déjà choisi (adresse de la page) reste consultable", () => {
    expect(lotsASaisir(lots, "c").map((l) => l.id)).toEqual(["a", "b", "c"]);
  });
  it("leur historique reste dans le bilan : le logement vendu garde ses lignes", () => {
    const f = calculerFoncier(bilan([lot("c", { loyers_cents: 300000, depenses: { travaux: 50000 } })]), P)!;
    expect(f.recettesCents).toBe(300000);
    expect(f.reel.lignes.find((l) => l.ligne === "224")!.cents).toBe(50000);
  });
});

describe("point 20 : le sélecteur de l'offre Plus commence après la limite de l'offre gratuite", () => {
  const paliers = [{ lots_max: 3, prix_mensuel_cents: 690 }, { lots_max: 5, prix_mensuel_cents: 990 }, { lots_max: null, prix_mensuel_cents: 8700 }];
  it("à 2 logements gratuits, le sélecteur commence à 3", () => {
    expect(logementsMinimumPayant(2)).toBe(3);
    expect(prixPourLogements(paliers, logementsMinimumPayant(2), 2)).toBe(690);
  });
  it("suit la limite lue en base, sans valeur écrite dans le code", () => {
    expect(logementsMinimumPayant(5)).toBe(6);
    expect(logementsMinimumPayant(1)).toBe(2);
  });
  it("une offre sans logements gratuits (Pro Agence) commence à 1", () => {
    expect(logementsMinimumPayant(0)).toBe(1);
  });
});
