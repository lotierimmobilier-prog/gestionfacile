import { describe, expect, it } from "vitest";
import { amortissement, mensualiteCents, moisDeLEcheance, restantDuAu, totauxCredit } from "../credit";

describe("crédit immobilier", () => {
  it("calcule la mensualité : 100 000 € à 3,50 % sur 20 ans = 579,96 €", () => {
    expect(mensualiteCents(10_000_000, 350, 240)).toBe(57_996);
  });
  it("sans intérêt, la mensualité est le capital divisé par la durée", () => {
    expect(mensualiteCents(12_000_00, 0, 120)).toBe(10_000);
  });
  it("le tableau rembourse exactement le capital et se termine à zéro", () => {
    const l = amortissement({ capitalCents: 10_000_000, tauxBp: 350, dureeMois: 240, dateDebut: "2026-07-01", assuranceMensuelleCents: 2_500 });
    expect(l).toHaveLength(240);
    expect(l.reduce((s, x) => s + x.capitalCents, 0)).toBe(10_000_000);
    expect(l[239].restantDuCents).toBe(0);
    // Premier mois : intérêts = 100 000 € × 3,5 % ÷ 12 = 291,67 €
    expect(l[0]).toMatchObject({ rang: 1, mois: "2026-07", interetsCents: 29_167, capitalCents: 57_996 - 29_167, assuranceCents: 2_500, totalCents: 57_996 + 2_500 });
    // La mensualité ne varie qu'au dernier mois (absorption de l'arrondi), de quelques centimes au plus.
    expect(Math.abs(l[239].mensualiteCents - 57_996)).toBeLessThan(200);
  });
  it("les intérêts baissent, le capital remboursé monte", () => {
    const l = amortissement({ capitalCents: 5_000_000, tauxBp: 400, dureeMois: 120, dateDebut: "2026-01-01", assuranceMensuelleCents: 0 });
    expect(l[1].interetsCents).toBeLessThan(l[0].interetsCents);
    expect(l[1].capitalCents).toBeGreaterThan(l[0].capitalCents);
  });
  it("nomme les mois à partir de la date de début, d'une année à l'autre", () => {
    expect(moisDeLEcheance("2026-11-15", 0)).toBe("2026-11");
    expect(moisDeLEcheance("2026-11-15", 2)).toBe("2027-01");
  });
  it("donne le capital restant dû à une date, et les totaux", () => {
    const c = { capitalCents: 1_200_000, tauxBp: 0, dureeMois: 12, dateDebut: "2026-07-01", assuranceMensuelleCents: 1_000 };
    const l = amortissement(c);
    expect(restantDuAu(l, "2026-06", c.capitalCents)).toBe(1_200_000);   // pas commencé
    expect(restantDuAu(l, "2026-07", c.capitalCents)).toBe(1_100_000);
    expect(restantDuAu(l, "2027-12", c.capitalCents)).toBe(0);           // soldé
    expect(totauxCredit(l)).toEqual({ interetsCents: 0, assuranceCents: 12_000, totalCents: 1_212_000 });
  });
});
