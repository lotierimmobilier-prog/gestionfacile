import { describe, expect, it } from "vitest";
import { euros } from "../argent";
import { peutComptabiliser, peutGerer, peutLire, estRoleDeGestion } from "../droits";
import { editionDe, etatQuota, joursEssaiRestants, offreConseillee } from "../offres";
import { lireErreur } from "../erreurs";
import { listeAFaire } from "../a-faire";

describe("montants", () => {
  it("affiche des centimes en euros, à la française", () => {
    expect(euros(65000)).toBe("650,00 €");
    expect(euros(1050)).toBe("10,50 €");
    expect(euros(123456789)).toBe("1 234 567,89 €");
    expect(euros(-10000)).toBe("−100,00 €");
    expect(euros(0)).toBe("0,00 €");
  });
  it("refuse un montant qui n'est pas un nombre entier de centimes", () => {
    expect(() => euros(10.5)).toThrow();
  });
});

describe("rôles (miroir des règles SQL)", () => {
  it("les rôles des espaces en ligne n'ouvrent pas la gestion", () => {
    for (const role of ["mandant", "locataire"] as const) {
      expect(estRoleDeGestion(role)).toBe(false);
      expect(peutLire(role)).toBe(false);
      expect(peutGerer(role)).toBe(false);
    }
  });
  it("le lecteur lit sans écrire", () => {
    expect(peutLire("lecteur")).toBe(true);
    expect(peutGerer("lecteur")).toBe(false);
    expect(peutComptabiliser("lecteur")).toBe(false);
  });
  it("le comptable passe des écritures mais ne gère pas les biens", () => {
    expect(peutComptabiliser("comptable")).toBe(true);
    expect(peutGerer("comptable")).toBe(false);
  });
  it("l'assistant gère les biens mais ne passe pas d'écritures", () => {
    expect(peutGerer("assistant")).toBe(true);
    expect(peutComptabiliser("assistant")).toBe(false);
  });
});

describe("offres et limite de lots", () => {
  it("l'édition découle du type de compte", () => {
    expect(editionDe("particulier")).toBe("particulier");
    expect(editionDe("sci")).toBe("particulier");
    expect(editionDe("agence")).toBe("pro");
  });
  it("compte gratuit : 2 lots, le 3e mène à l'abonnement", () => {
    expect(etatQuota({ utilises: 0, maximum: 2 })).toEqual({ illimite: false, restants: 2, atteint: false });
    expect(etatQuota({ utilises: 1, maximum: 2 })).toEqual({ illimite: false, restants: 1, atteint: false });
    expect(etatQuota({ utilises: 2, maximum: 2 })).toEqual({ illimite: false, restants: 0, atteint: true });
  });
  it("après rétrogradation, un dépassement ne donne pas un reste négatif", () => {
    expect(etatQuota({ utilises: 5, maximum: 2 })).toEqual({ illimite: false, restants: 0, atteint: true });
  });
  it("offre sans limite", () => {
    expect(etatQuota({ utilises: 40, maximum: null })).toEqual({ illimite: true, restants: null, atteint: false });
  });
  it("jours d'essai restants, jour de fin compris", () => {
    expect(joursEssaiRestants({ statut: "essai", essai_fin: "2026-12-27" }, new Date("2026-11-27T10:00:00+01:00"))).toBe(30);
    expect(joursEssaiRestants({ statut: "essai", essai_fin: "2026-11-27" }, new Date("2026-11-27T23:00:00+01:00"))).toBe(0);
    expect(joursEssaiRestants({ statut: "essai", essai_fin: "2026-11-20" }, new Date("2026-11-27T10:00:00+01:00"))).toBe(-7);
    expect(joursEssaiRestants({ statut: "actif", essai_fin: null }, new Date())).toBeNull();
  });
  it("conseille l'offre selon le nombre de logements annoncé", () => {
    expect(offreConseillee("particulier", 2)).toBe("gratuit");
    expect(offreConseillee("sci", 3)).toBe("plus");
    expect(offreConseillee("agence", 1)).toBe("pro");
  });
});

describe("erreurs métier", () => {
  it("la limite de lots renvoie vers l'abonnement", () => {
    expect(lireErreur({ code: "GF001", message: "Votre offre comprend 2 lots." })).toEqual({
      message: "Votre offre comprend 2 lots.", versAbonnement: true,
    });
  });
  it("une erreur métier garde son message, sans renvoi", () => {
    expect(lireErreur({ code: "GF002", message: "Vous avez déjà un compte gratuit." }).versAbonnement).toBe(false);
  });
  it("une erreur technique n'est jamais montrée telle quelle", () => {
    const e = lireErreur({ code: "42501", message: "permission denied for table lots" });
    expect(e.message).not.toContain("permission denied");
    expect(lireErreur(null).message.length).toBeGreaterThan(0);
  });
});

describe("liste « À faire »", () => {
  const base = { lotsReels: 0, lotsExemple: 0, quota: { utilises: 0, maximum: 2 }, joursEssai: null, peutGerer: true };
  it("compte neuf : ajouter un premier logement", () => {
    expect(listeAFaire(base).map((t) => t.code)).toEqual(["premier_lot"]);
  });
  it("exemple chargé : le signaler tant qu'il est là", () => {
    expect(listeAFaire({ ...base, lotsExemple: 2 }).map((t) => t.code)).toEqual(["premier_lot", "exemple"]);
    expect(listeAFaire({ ...base, lotsReels: 1, lotsExemple: 2, quota: { utilises: 1, maximum: 2 } }).map((t) => t.code)).toEqual(["exemple"]);
  });
  it("limite atteinte : proposer l'offre supérieure", () => {
    expect(listeAFaire({ ...base, lotsReels: 2, quota: { utilises: 2, maximum: 2 } }).map((t) => t.code)).toEqual(["limite"]);
  });
  it("essai : prévenir dans les 7 derniers jours, puis à l'expiration", () => {
    const pro = { ...base, lotsReels: 4, quota: { utilises: 4, maximum: null } };
    expect(listeAFaire({ ...pro, joursEssai: 20 })).toEqual([]);
    expect(listeAFaire({ ...pro, joursEssai: 5 }).map((t) => t.code)).toEqual(["essai_fin_proche"]);
    expect(listeAFaire({ ...pro, joursEssai: -1 }).map((t) => t.code)).toEqual(["essai_termine"]);
  });
  it("un lecteur n'a pas d'action de gestion à faire", () => {
    expect(listeAFaire({ ...base, peutGerer: false })).toEqual([]);
  });
});

import { contrasteSurBlanc, couleurAcceptable, declinaisons, mentionsLegales } from "../marque";

describe("marque de l'agence", () => {
  it("mesure le contraste d'une couleur sur blanc", () => {
    expect(contrasteSurBlanc("#000000")).toBeCloseTo(21, 1);
    expect(contrasteSurBlanc("#ffffff")).toBeCloseTo(1, 1);
    expect(contrasteSurBlanc("#1b3f94")).toBeGreaterThan(4.5);
    expect(contrasteSurBlanc("#0476c0")).toBeGreaterThan(4.5); // le bleu du logo, couleur par défaut
  });
  it("accepte une couleur lisible, refuse une couleur trop claire ou mal écrite", () => {
    expect(couleurAcceptable("#1b3f94")).toBe(true);
    expect(couleurAcceptable("#7A1F3D")).toBe(true);
    expect(couleurAcceptable("#ffd400")).toBe(false); // jaune : texte blanc illisible dessus
    expect(couleurAcceptable("#fff")).toBe(false);
    expect(couleurAcceptable("rouge")).toBe(false);
    expect(couleurAcceptable("#12345g")).toBe(false);
  });
  it("décline la couleur en teinte foncée et teinte pâle", () => {
    expect(declinaisons("#1b3f94")).toEqual({ base: "#1b3f94", fonce: "#153173", pale: "#e8ecf4" });
    expect(declinaisons("#000000").pale).toBe("#e6e6e6");
  });
  it("compose la ligne de mentions légales avec ce qui est renseigné, sans trou", () => {
    expect(mentionsLegales({
      raison_sociale: "Agence Chloé", forme_juridique: "SAS", capital_social: "10 000 €", siret: "12345678900011",
      rcs: "Lyon", carte_pro_numero: "CPI 6901 2026 000 000 001", carte_pro_delivree_par: "CCI Lyon Métropole", garant_nom: "Garant X",
    })).toBe("Agence Chloé, SAS au capital de 10 000 €. SIRET 123 456 789 00011, RCS Lyon. Carte professionnelle CPI 6901 2026 000 000 001 délivrée par CCI Lyon Métropole. Garantie financière : Garant X.");
    expect(mentionsLegales({ raison_sociale: "Agence Chloé" })).toBe("Agence Chloé.");
    expect(mentionsLegales({})).toBe("");
  });
});
