import { describe, expect, it } from "vitest";
import { composerRegularisation, lignesRegularisation, moisLisible, phraseProrata, prorataApplique, type DetailRegularisation } from "../regularisation";

// Scénario fictif : garage loué à partir du 1er septembre, provision de 20 € par mois, taxe d'enlèvement des ordures de 120 €, régularisation de l'année civile.
const prorata: DetailRegularisation & { periode_debut: string; periode_fin: string } = {
  periode_debut: "2026-01-01", periode_fin: "2026-12-31",
  charges_totales_cents: 12000, charges_reelles_cents: 4000, provisions_cents: 8000, solde_cents: -4000,
  occupation_debut: "2026-09-01", occupation_fin: "2026-12-31", mois_occupes: 4, mois_periode: 12,
};

describe("régularisation des charges : détail du prorata", () => {
  it("écrit les mois sans décimales inutiles", () => {
    expect(moisLisible(4)).toBe("4");
    expect(moisLisible("4.0000")).toBe("4");
    expect(moisLisible(3.6667)).toBe("3,67");
  });
  it("reconnaît qu'un prorata s'applique seulement si le locataire n'a pas occupé toute la période", () => {
    expect(prorataApplique(prorata)).toBe(true);
    expect(prorataApplique({ ...prorata, mois_occupes: 12 })).toBe(false);
    expect(prorataApplique({ charges_reelles_cents: 100, provisions_cents: 0, solde_cents: 100 })).toBe(false); // régularisation d'avant le prorata
  });
  it("détaille charges de la période, occupation, part du locataire, provisions et solde", () => {
    expect(lignesRegularisation(prorata)).toEqual([
      ["Charges récupérables payées sur la période", "120,00 €"],
      ["Occupation du 1er septembre 2026 au 31 décembre 2026 : 4 mois sur 12", ""],
      ["Part du locataire (4/12 de 120,00 €)", "40,00 €"],
      ["Provisions appelées au locataire", "80,00 €"],
      ["Trop-perçu restitué au locataire", "40,00 €"],
    ]);
  });
  it("sans prorata, garde les lignes simples", () => {
    expect(lignesRegularisation({ ...prorata, mois_occupes: 12, charges_reelles_cents: 12000, solde_cents: 4000 }).map((x) => x[0])).toEqual([
      "Charges récupérables payées", "Provisions appelées au locataire", "Complément à régler par le locataire"]);
  });
  it("explique le prorata dans le document remis au locataire", () => {
    const d = composerRegularisation({ bailleur: "Alice Test", locataire: "Camille Durand", logement: "3 rue des Lilas, 11000 Ville", regularisation: prorata, faitLe: "2026-11-30" });
    expect(d.titre).toBe("Régularisation des charges");
    expect(d.paragraphes.join(" ")).toContain("4 mois sur les 12 de la période");
    expect(d.paragraphes.join(" ")).toContain("120,00 €");
    expect(d.lignes.at(-1)).toEqual(["Trop-perçu restitué au locataire", "40,00 €"]);
    expect(phraseProrata({ ...prorata, mois_occupes: 12 })).toBeNull();
    expect(d.nomFichier).toBe("regularisation-charges-2026-01-01-2026-12-31.pdf");
  });
});

describe("courriel de la régularisation (envoi + espace locataire)", () => {
  it("annonce le décompte en pièce jointe et son dépôt dans l'espace du locataire", async () => {
    const { courrielRegularisation } = await import("../courriel");
    const m = courrielRegularisation({ bailleur: "Marie Exemple", logement: "1 rue des Tests, 75000 Paris" });
    expect(m.objet).toBe("Régularisation des charges");
    expect(m.texte).toContain("ci-joint");
    expect(m.texte).toContain("espace locataire");
  });
});
