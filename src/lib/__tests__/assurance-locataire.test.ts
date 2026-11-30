import { describe, expect, it } from "vitest";
import { listeAFaire, type EtatCompte } from "../a-faire";
import { etatAssurance, tachesAssurance } from "../assurance";
import { courrielAssurance } from "../courriel";

const AUJOURDHUI = "2026-11-30";

describe("état de l'attestation d'assurance", () => {
  it("aucune attestation notée", () => expect(etatAssurance(null, AUJOURDHUI).code).toBe("aucune"));
  it("valable plus de 30 jours", () => expect(etatAssurance("2027-06-30", AUJOURDHUI).code).toBe("valable"));
  it("à renouveler dans les 30 jours (jour 30 compris)", () => {
    expect(etatAssurance("2026-12-30", AUJOURDHUI).code).toBe("bientot");
    expect(etatAssurance("2026-12-31", AUJOURDHUI).code).toBe("valable");
  });
  it("valable le dernier jour, expirée le lendemain", () => {
    expect(etatAssurance("2026-11-30", AUJOURDHUI).code).toBe("bientot");
    expect(etatAssurance("2026-11-29", AUJOURDHUI).code).toBe("expiree");
  });
});

describe("tâches « À faire » de l'assurance", () => {
  const taches = tachesAssurance([
    { bailId: "b1", locataire: "Léa Exemple", fin: null },
    { bailId: "b2", locataire: "Marc Exemple", fin: "2026-12-15" },
    { bailId: "b3", locataire: "Zoé Exemple", fin: "2026-11-01" },
  ], AUJOURDHUI);
  it("rédige un libellé par situation", () => {
    expect(taches[0].titre).toBe("Attestation d'assurance de Léa Exemple : à demander");
    expect(taches[1].titre).toContain("à renouveler avant le");
    expect(taches[2].titre).toContain("expirée, à redemander");
  });
  it("seule l'attestation à venir n'est pas urgente", () => expect(taches.map((t) => t.expiree)).toEqual([true, false, true]));
  it("entrent dans la liste du tableau de bord, une ligne par location, pour qui gère le compte", () => {
    const etat = { lotsReels: 1, lotsExemple: 0, quota: { maximum: 2, utilises: 1 }, joursEssai: null, peutGerer: true, assurances: taches } as unknown as EtatCompte;
    const lignes = listeAFaire(etat).filter((t) => t.code.startsWith("assurance_"));
    expect(lignes.map((t) => t.code)).toEqual(["assurance_b1", "assurance_b2", "assurance_b3"]);
    expect(lignes[0].href).toBe("/locations/b1#assurance");
    expect(listeAFaire({ ...etat, peutGerer: false })).toEqual([]);
  });
});

describe("courriel de demande d'attestation", () => {
  it("demande l'attestation et dit comment répondre, sans date si aucune attestation n'est notée", () => {
    const m = courrielAssurance({ bailleur: "Marie Exemple", logement: "1 rue des Tests, 75000 Paris" });
    expect(m.objet).toBe("Votre attestation d'assurance habitation");
    expect(m.texte).toContain("une fois par an, à la demande du propriétaire");
    expect(m.texte).toContain("répondre à ce message");
    expect(m.texte).not.toContain("dernière attestation");
  });
  it("rappelle la date de fin de l'attestation déjà reçue", () => {
    const m = courrielAssurance({ bailleur: "Marie Exemple", logement: "1 rue des Tests, 75000 Paris", finLe: "2026-12-15" });
    expect(m.texte).toContain("valable jusqu'au 15 décembre 2026");
  });
});
