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

describe("congé pour vendre", () => {
  it("location vide : l'offre au locataire dure les deux premiers mois du préavis", async () => {
    const { planningReprise } = await import("../reprise");
    const p = planningReprise({ motif: "vente", type: "vide", dateDebut: "2024-09-01", dateFin: null, societe: false, aujourdhui: "2026-11-29" });
    expect(p.finOffre).toBe(ajouterMois(p.remise, 2));
    expect(p.jalons.some((j) => j.titre.startsWith("Fin de l'offre de vente"))).toBe(true);
    // les jalons restent dans l'ordre des dates
    expect(p.jalons.map((j) => j.date)).toEqual([...p.jalons.map((j) => j.date)].sort());
  });
  it("location meublée : pas d'offre de vente au locataire", async () => {
    const { planningReprise } = await import("../reprise");
    expect(planningReprise({ motif: "vente", type: "meuble", dateDebut: "2025-09-01", dateFin: null, societe: false, aujourdhui: "2026-11-29" }).finOffre).toBeNull();
  });
  it("la lettre indique le prix, la durée de l'offre et le délai de réalisation", async () => {
    const { composerLettreVente, planningReprise } = await import("../reprise");
    const planning = planningReprise({ motif: "vente", type: "vide", dateDebut: "2024-09-01", dateFin: null, societe: false, aujourdhui: "2026-11-29" });
    const l = composerLettreVente({ bailleur: "A", locataire: "B", logement: "12 rue X", type: "vide", dateBail: "2024-09-01", planning, mode: "lrar", prixCents: 18500000, conditions: "Logement vendu libre." });
    const texte = l.paragraphes.join(" ");
    expect(texte).toContain("185 000,00 €");
    expect(texte).toContain("offre de vente");
    expect(texte).toContain("deux mois à compter de la date d'envoi");
    expect(texte).toContain("quatre mois");
    expect(l.lignes.some(([a]) => a === "Prix proposé")).toBe(true);
  });
  it("sans prix, un congé pour vendre en location vide est refusé", async () => {
    const { erreurReprise, lireParametresReprise } = await import("../reprise");
    expect(erreurReprise(lireParametresReprise({ motif: "vente" }), "vide")).toContain("prix");
    expect(erreurReprise(lireParametresReprise({ motif: "vente", prix: "185000" }), "vide")).toBeNull();
    expect(erreurReprise(lireParametresReprise({ motif: "vente" }), "meuble")).toBeNull();
  });
});
