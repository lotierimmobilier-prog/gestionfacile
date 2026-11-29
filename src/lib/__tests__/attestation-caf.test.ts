import { writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("attestation de loyer CAF", () => {
  it("formate les montants en centimes entiers", async () => {
    const { montantCaf } = await import("../attestation-caf");
    expect(montantCaf(65000)).toBe("650,00");
    expect(montantCaf(123450)).toBe("1 234,50");
    expect(montantCaf(5)).toBe("0,05");
  });
  it("remplit le formulaire officiel sans erreur, avec des caractères inattendus", async () => {
    const { attestationCafPdf } = await import("../attestation-caf");
    const pdf = await attestationCafPdf({
      bailleur: "Jérôme Bouba", adresseBailleur: "40 rue Française, 34500 Béziers", telephone: "04 67 00 00 00", email: "contact@exemple.test", siret: "45211729400044",
      locataire1: "Camille Durand", locataire2: "Léa Roux — Œuvre", enTitreDepuis: "01/09/2025", adresseLogement: "12 rue des Lilas\n34000 Montpellier", surface: "42,5",
      meuble: false, colocation: true, nbColocataires: "2", moisEntree: "septembre 2025", loyerHC: "650,00", charges: "50,00", loyerCC: "700,00",
      aJour: false, dernierLoyerAcquitte: "octobre 2026", versementDirect: true, decenceConforme: true, faitA: "Béziers", leDate: "29/11/2026", iban: "FR7630006000011234567890189",
    });
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
    if (process.env.CAF_SORTIE) writeFileSync(process.env.CAF_SORTIE, pdf);
  });
});
