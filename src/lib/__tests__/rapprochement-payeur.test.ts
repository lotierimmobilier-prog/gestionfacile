import { describe, expect, it } from "vitest";
import { montantsAttendus, organismeDuLibelle, proposer, type CandidatBail, type LigneReleve } from "../releve";

const l = (libelle: string, montantCents: number): LigneReleve => ({ date: "2026-11-05", libelle, montantCents });

describe("rapprochement : qui paie ? (données fictives)", () => {
  it("reconnaît la CAF, la MSA et les prestations familiales dans le libellé", () => {
    expect(organismeDuLibelle("VIR SEPA CAF DE L AUDE PRESTATIONS")).toBe("caf");
    expect(organismeDuLibelle("VIR SEPA CAF DU NORD")).toBe("caf");
    expect(organismeDuLibelle("PRESTATIONS FAMILIALES NOVEMBRE")).toBe("caf");
    expect(organismeDuLibelle("Virement MSA Languedoc")).toBe("msa");
    expect(organismeDuLibelle("VIR M.S.A. ARMORIQUE")).toBe("msa");
  });
  it("ne prend pas un mot qui contient CAF pour la CAF", () => {
    expect(organismeDuLibelle("VIR CAFE DE LA GARE")).toBeNull();
    expect(organismeDuLibelle("VIR CAMILLE DURAND LOYER")).toBeNull();
    expect(organismeDuLibelle("")).toBeNull();
  });
});

describe("rapprochement : montants attendus d'une location avec aide", () => {
  // T2 fictif : 470 € par mois, aide prévue de 209,50 €, un reste dû de 470 € sur novembre.
  const t2: CandidatBail = { bailId: "t2", designation: "T2", locataires: "Camille Durand", mensualiteCents: 47000, soldeCents: 47000, aideCents: 20950, aideOrganisme: "caf", restesCents: [47000] };
  const studio: CandidatBail = { bailId: "st", designation: "Studio", locataires: "Hugo Petit", mensualiteCents: 38000, soldeCents: 0, aideCents: 0, aideOrganisme: null, restesCents: [] };

  it("accepte l'échéance, le solde, l'échéance moins l'aide et le reste dû", () => {
    expect(montantsAttendus(t2).sort((a, b) => a - b)).toEqual([26050, 47000]);
    expect(montantsAttendus({ ...t2, restesCents: [26050, 10000] }).sort((a, b) => a - b)).toEqual([5100, 10000, 26050, 47000]);
  });
  it("le virement du locataire de 260,50 € (470 € − aide de 209,50 €) est une correspondance sûre", () => {
    expect(proposer(l("VIR DURAND CAMILLE LOYER", 26050), [t2, studio])).toEqual({ bailId: "t2", sur: "nom et montant" });
  });
  it("le reste dû du mois est reconnu quand la CAF a déjà versé sa part", () => {
    // La CAF a versé 209,50 € : il reste 260,50 € sur novembre ; une échéance entamée de 100 € reste aussi une somme attendue.
    const apres: CandidatBail = { ...t2, soldeCents: 26050, restesCents: [26050] };
    expect(proposer(l("VIR DURAND", 26050), [apres, studio])).toEqual({ bailId: "t2", sur: "nom et montant" });
    expect(proposer(l("VIR DURAND", 10000), [{ ...apres, restesCents: [26050, 10000] }, studio])).toEqual({ bailId: "t2", sur: "nom et montant" });
  });
  it("sans l'aide ni les restes, le même virement n'est reconnu que par le nom (comportement d'avant)", () => {
    const ancien: CandidatBail = { bailId: "t2", designation: "T2", locataires: "Camille Durand", mensualiteCents: 47000, soldeCents: 0 };
    expect(proposer(l("VIR DURAND CAMILLE LOYER", 26050), [ancien, studio])).toEqual({ bailId: "t2", sur: "nom" });
  });
  it("suggère le virement de la CAF égal à l'aide prévue de la location qui a une aide", () => {
    expect(proposer(l("VIR SEPA CAF DE L AUDE PRESTATIONS", 20950), [t2, studio])).toEqual({ bailId: "t2", sur: "aide" });
  });
  it("ne suggère pas ce virement s'il vient d'un autre organisme que celui de l'aide, ni sans mention de CAF ou MSA", () => {
    expect(proposer(l("VIR MSA PRESTATIONS", 20950), [t2, studio])).toBeNull();
    expect(proposer(l("VIR SEPA PRESTATIONS DIVERSES", 20950), [t2, studio])).toBeNull();
  });
  it("deux locations avec la même aide : le doute profite au bailleur, rien n'est suggéré", () => {
    const autre: CandidatBail = { ...t2, bailId: "t3", locataires: "Léa Martin" };
    expect(proposer(l("VIR CAF PRESTATIONS", 20950), [t2, autre])).toBeNull();
  });
  it("le virement d'aide n'est jamais « sûr » : il ne part pas dans le rapprochement par lot", () => {
    expect(proposer(l("VIR CAF DURAND", 20950), [t2, studio])?.sur).not.toBe("nom et montant");
  });
});
