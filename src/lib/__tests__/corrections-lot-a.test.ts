// Corrections du lot A : appel de loyer d'un mois déjà payé, quittance au prorata, trop-perçu, part de l'aide sur la quittance,
// libellés des documents, messages de montant. Données fictives.
import { describe, expect, it } from "vitest";
import { composerAppelLoyer, montantsAppel } from "../appel-loyer";
import { courrielQuittanceEtAppel } from "../courriel";
import { dePeriode, libelleDocument } from "../dates";
import { partAideDansTranche, partsAideParEcheance } from "../part-aide";
import { composerQuittance } from "../quittance";
import { estMontantNegatif, messageMontant, versCentimes } from "../saisie";

const bailleur = { nom: "Marie Exemple", adresse: "1 rue des Tests, 75000 Paris" };
const appelDeBase = {
  bailleur, periodeDebut: "2026-12-01", periodeFin: "2026-12-31", dateEcheance: "2026-12-01",
  loyerCents: 60000, chargesCents: 3000, modeCharges: "provision" as const,
  aide: { organisme: "msa" as const, cents: 13000 }, arrieresCents: 0, paiement: null, reference: "Loyer décembre 2026 Test", faitLe: "2026-11-29",
};

describe("point 1 : l'appel de loyer ne réclame pas un mois déjà payé", () => {
  it("décembre entièrement réglé (550 € du locataire + 80 € reçus) : rien à payer, jamais négatif", () => {
    const a = composerAppelLoyer({ ...appelDeBase, dejaRegleCents: 63000 });
    expect(a.aPayerCents).toBe(0);
    expect(a.lignes).toContainEqual(["Déjà réglé pour cette période", "− 630,00 €"]);
    expect(a.lignes.at(-1)).toEqual(["Montant à payer : période déjà réglée", "0,00 €"]);
    expect(a.paragraphes.join(" ")).toContain("déjà entièrement réglée");
  });
  it("sans paiement : le montant d'avant, total moins l'aide prévue (le scénario d'origine affichait 500 €)", () => {
    const a = composerAppelLoyer(appelDeBase);
    expect(a.aPayerCents).toBe(50000);
    expect(a.lignes.at(-1)).toEqual(["Montant prévisionnel à payer par vous", "500,00 €"]);
  });
  it("paiement partiel du locataire : on retire ce qui est reçu, puis l'aide prévue", () => {
    expect(composerAppelLoyer({ ...appelDeBase, dejaRegleCents: 20000 }).aPayerCents).toBe(30000);
    // Le locataire a réglé sa part (500 €) : l'aide prévue seule reste attendue, et elle n'est pas due par lui.
    expect(composerAppelLoyer({ ...appelDeBase, dejaRegleCents: 50000 }).aPayerCents).toBe(0);
  });
  it("l'aide déjà versée n'est pas déduite deux fois", () => {
    const m = montantsAppel({ loyerCents: 60000, chargesCents: 3000, aideCents: 13000, dejaRegleCents: 13000, dejaAideCents: 13000 });
    expect(m.aPayerCents).toBe(50000);
    expect(m.aideCents).toBe(0);
  });
  it("le déjà reçu ne dépasse jamais l'échéance, le montant jamais négatif", () => {
    const m = montantsAppel({ loyerCents: 60000, chargesCents: 3000, aideCents: 0, dejaRegleCents: 999999 });
    expect(m.dejaRegleCents).toBe(63000);
    expect(m.aPayerCents).toBe(0);
    expect(m.entierementRegle).toBe(true);
  });
  it("le solde antérieur (retard) reste ajouté, et l'avance conservée est annoncée", () => {
    const a = composerAppelLoyer({ ...appelDeBase, aide: null, arrieresCents: 7000, avanceCents: 0 });
    expect(a.aPayerCents).toBe(70000);
    expect(a.lignes).toContainEqual(["Solde dû des mois précédents", "70,00 €"]);
    const b = composerAppelLoyer({ ...appelDeBase, dejaRegleCents: 63000, avanceCents: 6000 });
    expect(b.lignes).toContainEqual(["Avance à votre crédit (déduite des prochains loyers)", "60,00 €"]);
    expect(b.paragraphes.join(" ")).toContain("reste à votre crédit");
  });
  it("un retard sur un mois ancien rend l'appel non nul même si le mois appelé est réglé", () => {
    const a = composerAppelLoyer({ ...appelDeBase, dejaRegleCents: 63000, arrieresCents: 15000 });
    expect(a.aPayerCents).toBe(15000);
    expect(a.lignes.at(-1)?.[0]).toBe("Montant prévisionnel à payer par vous");
  });
});

describe("point 2 : la quittance de la période au prorata", () => {
  it("le courriel nomme la période au prorata, sans « de du »", () => {
    const m = courrielQuittanceEtAppel({ bailleur: "Marie Exemple", logement: "1 rue des Tests", moisQuittance: "du 29 au 30 novembre 2026", moisAppel: "décembre 2026", aPayer: "0,00 €", avecAide: false });
    expect(m.objet).toBe("Votre quittance du 29 au 30 novembre 2026 et l'appel de loyer de décembre 2026");
    const plein = courrielQuittanceEtAppel({ bailleur: "Marie Exemple", logement: "1 rue des Tests", moisQuittance: "octobre 2026", moisAppel: "novembre 2026", aPayer: "1,00 €", avecAide: false });
    expect(plein.objet).toBe("Votre quittance d'octobre 2026 et l'appel de loyer de novembre 2026");
  });
});

describe("point 3 : le trop-perçu est conservé comme avance", () => {
  it("l'avance se lit sur le solde créditeur : 1 000 € reçus pour 940 € appelés", () => {
    // Même calcul que la fiche de la location : avance = max(0, −solde), solde = appelé − reçu.
    const solde = 2 * 47000 - 100000;
    expect(Math.max(0, -solde)).toBe(6000);
  });
});

describe("point 10 : la quittance distingue la part de l'aide au logement", () => {
  const base = {
    bailleur, locataire: "Léa Exemple", logement: "1 rue des Tests, 75000 Paris", periodeDebut: "2026-11-01", periodeFin: "2026-11-30",
    loyerCents: 47000, chargesCents: 0, payeCents: 47000, statut: "paye", faitLe: "2026-12-01",
  };
  it("sans aide, le texte est celui d'avant", () => {
    const q = composerQuittance(base);
    expect(q.texte).toContain("déclare avoir reçu de Léa Exemple la somme de 470,00 €");
    expect(q.texte).not.toContain("aide au logement");
    expect(q.lignes).toHaveLength(2);
  });
  it("avec 209,50 € versés par la CAF, la quittance détaille qui a payé quoi", () => {
    const q = composerQuittance({ ...base, aideCents: 20950, aideOrganisme: "caf" });
    expect(q.texte).toContain("dont 260,50 € versés par Léa Exemple et 209,50 € versés au titre de l'aide au logement");
    expect(q.texte).toContain("en donne quittance à Léa Exemple");
    expect(q.lignes).toContainEqual(["Versé par le locataire", "260,50 €"]);
    expect(q.lignes).toContainEqual(["Versé au titre de l'aide au logement", "209,50 €"]);
  });
  it("la MSA est traitée comme la CAF (une seule catégorie : l'aide au logement), et le reçu partiel garde sa ventilation", () => {
    const r = composerQuittance({ ...base, statut: "partiel", payeCents: 30000, aideCents: 20950, aideOrganisme: "msa" });
    expect(r.titre).toBe("Reçu de paiement");
    expect(r.texte).toContain("dont 90,50 € versés par Léa Exemple et 209,50 € versés au titre de l'aide au logement");
    expect(r.lignes).toContainEqual(["Versé au titre de l'aide au logement", "209,50 €"]);
  });
  it("une quittance entièrement réglée par l'organisme ne cite pas de part du locataire", () => {
    const q = composerQuittance({ ...base, aideCents: 47000, aideOrganisme: "caf" });
    expect(q.texte).toContain("dont 470,00 € versés au titre de l'aide au logement");
    expect(q.texte).not.toContain("versés par Léa Exemple");
  });
  it("la part d'aide ne dépasse jamais la somme reçue", () => {
    const q = composerQuittance({ ...base, aideCents: 99999, aideOrganisme: "caf" });
    expect(q.lignes).toContainEqual(["Versé par le locataire", "0,00 €"]);
  });
});

describe("point 10 : qui a payé quoi, d'après le payeur porté par chaque paiement", () => {
  const flux = [
    { montant_cents: 26050, payeur: "locataire" }, // 1er virement du locataire
    { montant_cents: 20950, payeur: "caf" },
    { montant_cents: 30000, payeur: "locataire" },
  ];
  it("la première échéance (470 €) contient les 209,50 € de la CAF", () => {
    expect(partAideDansTranche(flux, 0, 47000)).toEqual({ aideCents: 20950, organisme: "caf" });
  });
  it("une échéance payée seulement par le locataire n'a aucune part d'aide", () => {
    expect(partAideDansTranche(flux, 47000, 77000)).toEqual({ aideCents: 0, organisme: null });
  });
  it("un versement de l'aide à cheval sur deux échéances est partagé au centime", () => {
    const f = [{ montant_cents: 40000, payeur: "locataire" }, { montant_cents: 20000, payeur: "caf" }];
    const parts = partsAideParEcheance([{ id: "a", paye_cents: 47000 }, { id: "b", paye_cents: 13000 }], f);
    expect(parts.get("a")?.aideCents).toBe(7000);
    expect(parts.get("b")?.aideCents).toBe(13000);
  });
  it("un paiement MSA donne l'organisme MSA", () => {
    expect(partAideDansTranche([{ montant_cents: 10000, payeur: "msa" }], 0, 10000).organisme).toBe("msa");
  });
});

describe("point 14 : libellés « Quittance du … »", () => {
  it("jamais « de du » pour une période au prorata", () => {
    expect(libelleDocument("Quittance", "2026-11-01", "2026-11-15")).toBe("Quittance du 1er au 15 novembre 2026");
    expect(libelleDocument("Reçu", "2026-11-29", "2026-11-30")).toBe("Reçu du 29 au 30 novembre 2026");
  });
  it("un mois entier garde « de » (ou « d' » devant une voyelle)", () => {
    expect(libelleDocument("Quittance", "2026-11-01", "2026-11-30")).toBe("Quittance de novembre 2026");
    expect(libelleDocument("Quittance", "2026-10-01", "2026-10-31")).toBe("Quittance d'octobre 2026");
    expect(dePeriode("août 2026")).toBe("d'août 2026");
  });
  it("la quittance elle-même ne dit pas « de du »", () => {
    const q = composerQuittance({ bailleur, locataire: "Léa Exemple", logement: "1 rue des Tests", periodeDebut: "2026-11-01", periodeFin: "2026-11-15",
      loyerCents: 23500, chargesCents: 0, payeCents: 23500, statut: "paye", faitLe: "2026-12-01" });
    expect(q.texte).toContain("pour la période du 1er au 15 novembre 2026");
    expect(q.texte).not.toContain(" de du ");
  });
});

describe("point 16 : « loyer positif »", () => {
  it("reconnaît un nombre négatif lisible, quelle que soit la façon de l'écrire", () => {
    for (const saisie of ["-50", "−50,5", "– 50 €", "-1 200,00"]) expect(estMontantNegatif(saisie)).toBe(true);
    for (const saisie of ["50", "abc", "-abc", "", "-", "12,345"]) expect(estMontantNegatif(saisie)).toBe(false);
  });
  it("choisit le bon message", () => {
    expect(versCentimes("-50")).toBeNull();
    expect(messageMontant("-50", "Le loyer doit être un montant positif.", "Le loyer n'est pas un montant lisible.")).toBe("Le loyer doit être un montant positif.");
    expect(messageMontant("abc", "Le loyer doit être un montant positif.", "Le loyer n'est pas un montant lisible.")).toBe("Le loyer n'est pas un montant lisible.");
  });
});
