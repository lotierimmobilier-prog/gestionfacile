import { describe, expect, it } from "vitest";
import { ajouterMois, planningReprise } from "../reprise";

describe("congé pour reprise : dates", () => {
  it("ajoute des mois sans déborder sur le mois suivant", () => {
    expect(ajouterMois("2026-08-31", -6)).toBe("2026-02-28");
    expect(ajouterMois("2028-08-31", -6)).toBe("2028-02-29");
    expect(ajouterMois("2026-01-15", 12)).toBe("2027-01-15");
  });
  it("location vide : six mois avant l'échéance du bail", () => {
    const p = planningReprise({ type: "vide", dateDebut: "2024-09-01", dateFin: null, societe: false, aujourdhui: "2026-11-29" });
    expect(p.echeance).toBe("2027-09-01");
    expect(p.limiteReception).toBe("2027-03-01");
    expect(p.dansLesDelais).toBe(true);
    expect(p.reporte).toBe(false);
  });
  it("location meublée : trois mois, bail d'un an reconduit", () => {
    const p = planningReprise({ type: "meuble", dateDebut: "2025-09-01", dateFin: null, societe: false, aujourdhui: "2026-11-29" });
    expect(p.echeance).toBe("2027-09-01");
    expect(p.limiteReception).toBe("2027-06-01");
  });
  it("délai manqué pour cette échéance : le congé est reporté à la reconduction suivante", () => {
    const p = planningReprise({ type: "vide", dateDebut: "2024-01-15", dateFin: null, societe: false, aujourdhui: "2026-11-29" });
    expect(p.echeance).toBe("2030-01-15");
    expect(p.reporte).toBe(true);
  });
  it("une société reconduit pour six ans", () => {
    const p = planningReprise({ type: "vide", dateDebut: "2024-01-15", dateFin: null, societe: true, aujourdhui: "2026-11-29" });
    expect(p.echeance).toBe("2030-01-15");
  });
  it("une remise prévue après la date limite est signalée", () => {
    const p = planningReprise({ type: "vide", dateDebut: "2024-09-01", dateFin: "2027-09-01", societe: false, aujourdhui: "2026-11-29", remise: "2027-03-10" });
    expect(p.echeance).toBe("2030-09-01");
  });
});
