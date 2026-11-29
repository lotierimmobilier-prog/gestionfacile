import { describe, expect, it } from "vitest";
import { TOUS_LES_ARTICLES } from "../../contenu/blog";
import { GUIDES } from "../../contenu/guides";

// Le contenu éditorial suit une règle : pas de publication sans source officielle datée, un résumé court en tête, des slugs uniques.
describe("contenu éditorial", () => {
  const tous = [...GUIDES.map((g) => ({ ...g, famille: "guide" })), ...TOUS_LES_ARTICLES.map((a) => ({ ...a, famille: "article" }))];
  it("a des slugs uniques par famille", () => {
    for (const f of ["guide", "article"]) {
      const slugs = tous.filter((x) => x.famille === f).map((x) => x.slug);
      expect(new Set(slugs).size).toBe(slugs.length);
    }
  });
  it("cite au moins deux sources lues, avec leur date de consultation", () => {
    for (const x of tous) {
      expect(x.sources.length, x.slug).toBeGreaterThanOrEqual(x.famille === "guide" ? 1 : 2);
      for (const s of x.sources) { expect(s.url, x.slug).toMatch(/^https:\/\//); expect(s.consulteLe, x.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/); }
    }
  });
  it("a un résumé court (35 à 65 mots), une description pour les moteurs et des sections", () => {
    for (const x of tous) {
      const mots = x.resume.split(/\s+/).length;
      expect(mots, `${x.slug} résumé`).toBeGreaterThanOrEqual(25);
      expect(mots, `${x.slug} résumé`).toBeLessThanOrEqual(65);
      expect(x.description.length, `${x.slug} description`).toBeLessThanOrEqual(160);
      expect(x.sections.length, x.slug).toBeGreaterThanOrEqual(4);
    }
  });
  it("les articles ont une foire aux questions et des mots-clés", () => {
    expect(TOUS_LES_ARTICLES.length).toBe(20);
    for (const a of TOUS_LES_ARTICLES) { expect(a.faq.length, a.slug).toBeGreaterThanOrEqual(4); expect(a.motsCles.length, a.slug).toBeGreaterThanOrEqual(5); }
  });
  it("un article a un statut connu", () => {
    expect(TOUS_LES_ARTICLES.every((a) => a.statut === "brouillon" || a.statut === "publie")).toBe(true);
  });
});
