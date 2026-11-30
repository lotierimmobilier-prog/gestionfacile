import { describe, expect, it } from "vitest";
import { listeAFaire, type EtatCompte } from "../a-faire";
import { aideRetenue, ouvreDroitAide } from "../aide-logement";
import { tachesPreavis } from "../preavis-a-faire";

describe("aide au logement : seuls les baux d'habitation y ouvrent droit", () => {
  it("habitation : oui", () => {
    for (const t of ["vide", "meuble", "mobilite", "etudiant"]) expect(ouvreDroitAide(t)).toBe(true);
  });
  it("garage, commercial, professionnel, inconnu : non", () => {
    for (const t of ["garage", "commercial", "professionnel", "", null, undefined]) expect(ouvreDroitAide(t)).toBe(false);
  });
  it("l'appel de loyer d'un garage ne porte aucune aide, même si une valeur traîne en base", () => {
    expect(aideRetenue("garage", "caf", 13000)).toBeNull();
    expect(aideRetenue("vide", "caf", 13000)).toEqual({ organisme: "caf", cents: 13000 });
    expect(aideRetenue("vide", null, 13000)).toBeNull();
    expect(aideRetenue("meuble", "msa", 0)).toBeNull();
  });
});

describe("préavis en cours : tâche « À faire »", () => {
  const p = { bailId: "b1", locataire: "Claire Test", finPreavis: "2026-12-30" };
  it("rédige le libellé attendu", () => {
    const [t] = tachesPreavis([p], "2026-11-30");
    expect(t.titre).toBe("Préavis de Claire Test : fin le 30/12, fixer l'état des lieux de sortie");
    expect(t.jours).toBe(30);
  });
  it("ignore un préavis terminé, garde celui qui finit aujourd'hui, trie par date", () => {
    const r = tachesPreavis([p, { ...p, bailId: "b2", finPreavis: "2026-11-29" }, { ...p, bailId: "b3", finPreavis: "2026-11-30" }], "2026-11-30");
    expect(r.map((x) => x.bailId)).toEqual(["b3", "b1"]);
  });
  it("apparaît dans la liste À faire", () => {
    const etat: EtatCompte = { lotsReels: 1, lotsExemple: 0, quota: { utilises: 1, maximum: 2 } as EtatCompte["quota"], joursEssai: null, peutGerer: true, preavis: tachesPreavis([p], "2026-11-30") };
    const t = listeAFaire(etat).find((x) => x.code === "preavis_b1");
    expect(t?.titre).toContain("fixer l'état des lieux de sortie");
    expect(t?.href).toBe("/locations/b1#preavis");
  });
});
