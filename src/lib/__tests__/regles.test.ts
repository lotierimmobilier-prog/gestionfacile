import { courrielDocumentPartage, courrielInvitation } from "../courriel";
import { communesDuCodePostal, suggestionsAdresse } from "../adresse";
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
    expect(offreConseillee("particulier", 3, 3)).toBe("gratuit");   // la limite gratuite se règle dans l'administration
    expect(offreConseillee("particulier", 2, 1)).toBe("plus");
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
  it("loyers en retard : UNE carte avec le total dû ; un seul locataire en retard mène directement à sa location", () => {
    const taches = listeAFaire({ ...base, lotsReels: 1, quota: { utilises: 1, maximum: 2 },
      retards: [{ bailId: "b1", locataire: "Camille Durand", logement: "Studio", resteCents: 130000, echeances: 2 }] });
    expect(taches[0]).toMatchObject({ code: "retards", titre: "1 locataire en retard, 1 300,00 € à recevoir", detail: "Camille Durand : 2 loyers impayés pour Studio.", href: "/locations/b1" });
  });
  it("révisions à faire : une seule ligne, qui mène à la page des révisions", () => {
    const t = listeAFaire({ ...base, lotsReels: 1, quota: { utilises: 1, maximum: 2 }, revisions: 3 });
    expect(t.map((x) => x.code)).toEqual(["revisions"]);
    expect(t[0]).toMatchObject({ titre: "3 loyers à réviser", href: "/revisions" });
  });
  it("départ ouvert : le dépôt à restituer est rappelé, en urgence si le délai est dépassé", () => {
    const t = listeAFaire({ ...base, lotsReels: 1, quota: { utilises: 1, maximum: 2 },
      departs: [{ bailId: "b1", locataire: "Léa Martin", dateLimite: "2026-12-31", enRetard: false }, { bailId: "b2", locataire: "Tom Roux", dateLimite: "2026-10-31", enRetard: true }] });
    expect(t[0]).toMatchObject({ code: "depart_b1", ton: "alerte", detail: "À rendre au plus tard le 31 décembre 2026.", href: "/locations/b1#depart" });
    expect(t[1]).toMatchObject({ code: "depart_b2", ton: "bloquant", etiquette: "En retard" });
  });
  it("sans adresse de bailleur, le tableau de bord le demande avant la première quittance", () => {
    const t = listeAFaire({ ...base, lotsReels: 1, quota: { utilises: 1, maximum: 2 }, bailleurAConfigurer: true });
    expect(t.find((x) => x.code === "adresse_bailleur")).toMatchObject({ titre: "Renseignez votre adresse de bailleur", href: "/parametres#bailleur" });
  });
  it("sans compte où payer, le tableau de bord le demande dès qu'une location est en cours", () => {
    const t = listeAFaire({ ...base, lotsReels: 1, quota: { utilises: 1, maximum: 2 }, paiementAConfigurer: true });
    expect(t.find((x) => x.code === "coordonnees_paiement")).toMatchObject({ titre: "Indiquez où vos locataires paient", href: "/parametres#paiement" });
    expect(listeAFaire({ ...base, lotsReels: 1, quota: { utilises: 1, maximum: 2 } }).some((x) => x.code === "coordonnees_paiement")).toBe(false);
  });
  it("une autorisation bancaire qui expire est rappelée, en urgence si elle a expiré", () => {
    const t = listeAFaire({ ...base, lotsReels: 1, quota: { utilises: 1, maximum: 2 }, banques: [{ nom: "Ma Banque", jours: 9 }, { nom: "Autre", jours: 0 }] });
    expect(t.find((x) => x.code === "banque_Ma Banque")).toMatchObject({ ton: "alerte", titre: "L'autorisation de Ma Banque expire dans 9 jours", href: "/rapprochement#synchro" });
    expect(t.find((x) => x.code === "banque_Autre")).toMatchObject({ ton: "bloquant", etiquette: "Expirée", titre: "L'autorisation de Autre a expiré" });
  });
  it("des entrées de relevé non rapprochées sont rappelées", () => {
    const t = listeAFaire({ ...base, lotsReels: 1, quota: { utilises: 1, maximum: 2 }, releves: 3 });
    expect(t.find((x) => x.code === "releve_a_rapprocher")).toMatchObject({ titre: "3 entrées de votre relevé à rapprocher", href: "/rapprochement" });
    expect(listeAFaire({ ...base, lotsReels: 1, quota: { utilises: 1, maximum: 2 }, releves: 0 }).some((x) => x.code === "releve_a_rapprocher")).toBe(false);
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

import { faq } from "@/contenu/faq";
const FAQ = faq(2);
import { GUIDES } from "@/contenu/guides";
import { dateLongue } from "../dates";

describe("contenus publics (référencement)", () => {
  it("écrit une date en toutes lettres", () => {
    expect(dateLongue("2026-11-27")).toBe("27 novembre 2026");
    expect(dateLongue("2024-07-01")).toBe("1er juillet 2024");
  });
  it("chaque guide a une adresse unique, un titre et une description aux bonnes longueurs", () => {
    expect(new Set(GUIDES.map((g) => g.slug)).size).toBe(GUIDES.length);
    for (const g of GUIDES) {
      expect(g.slug).toMatch(/^[a-z0-9-]+$/);
      expect(g.titre.length, g.slug).toBeLessThanOrEqual(65);
      expect(g.description.length, g.slug).toBeGreaterThanOrEqual(70);
      expect(g.description.length, g.slug).toBeLessThanOrEqual(160);
      expect(g.resume.length, g.slug).toBeLessThanOrEqual(320);
    }
  });
  it("aucun guide ne se publie sans source officielle datée", () => {
    for (const g of GUIDES) {
      expect(g.sources.length, g.slug).toBeGreaterThan(0);
      for (const s of g.sources) {
        expect(s.url).toMatch(/^https:\/\/www\.(service-public\.gouv\.fr|legifrance\.gouv\.fr)\//);
        expect(s.consulteLe).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
  });
  it("l'exemple chiffré du guide de révision est exact", () => {
    expect(Math.round((50700 * 145.77) / 144.51)).toBe(51142);
  });
  it("chaque réponse de la foire aux questions tient seule", () => {
    expect(new Set(FAQ.map((q) => q.question)).size).toBe(FAQ.length);
    for (const q of FAQ) {
      expect(q.question.endsWith("?"), q.question).toBe(true);
      expect(q.reponse.length, q.question).toBeGreaterThanOrEqual(60);
      expect(q.reponse, q.question).not.toMatch(/ci-dessus|ci-dessous|voir plus haut/);
    }
  });
});

import { versCentimes } from "../saisie";
import { moisAnnee, periodeLisible } from "../dates";
import { composerQuittance } from "../quittance";

describe("saisie des montants", () => {
  it("lit un montant écrit à la française", () => {
    expect(versCentimes("650")).toBe(65000);
    expect(versCentimes("650,5")).toBe(65050);
    expect(versCentimes("650.50")).toBe(65050);
    expect(versCentimes(" 1 200,00 € ")).toBe(120000);
    expect(versCentimes("0,07")).toBe(7);
    expect(versCentimes("329,03")).toBe(32903); // pas d'erreur d'arrondi binaire
  });
  it("refuse ce qui n'est pas un montant", () => {
    for (const t of ["", "abc", "-5", "12,345", "1,2,3", "12 €€"]) expect(versCentimes(t), t).toBeNull();
  });
});

describe("périodes", () => {
  it("nomme un mois et une période", () => {
    expect(moisAnnee("2026-03-01")).toBe("mars 2026");
    expect(periodeLisible("2026-04-01", "2026-04-30")).toBe("avril 2026");
    expect(periodeLisible("2026-03-15", "2026-03-31")).toBe("du 15 au 31 mars 2026");
    expect(periodeLisible("2026-02-01", "2026-02-10")).toBe("du 1er au 10 février 2026");
    expect(periodeLisible("2026-10-01", "2026-12-01")).toBe("du 1er octobre 2026 au 1er décembre 2026");
  });
});

describe("quittance ou reçu", () => {
  const base = {
    bailleur: { nom: "Alice Martin", adresse: "1 rue Haute, 69001 Lyon" },
    locataire: "Mme Camille Durand", logement: "12 rue des Lilas, 69003 Lyon",
    periodeDebut: "2026-11-01", periodeFin: "2026-11-30", loyerCents: 60000, chargesCents: 5000, faitLe: "2026-11-27",
  };
  it("échéance soldée : quittance, loyer et charges distingués", () => {
    const q = composerQuittance({ ...base, payeCents: 65000, statut: "paye" });
    expect(q.titre).toBe("Quittance de loyer");
    expect(q.lignes).toEqual([["Loyer hors charges (HC)", "600,00 €"], ["Provision pour charges", "50,00 €"], ["Total charges comprises (CC)", "650,00 €"]]);
    expect(q.texte).toContain("donne quittance");
    expect(q.texte).toContain("novembre 2026");
    expect(q.nomFichier).toBe("quittance-2026-11.pdf");
  });
  it("paiement partiel : reçu, jamais quittance (cas du cahier des charges)", () => {
    const r = composerQuittance({ ...base, payeCents: 30000, statut: "partiel" });
    expect(r.titre).toBe("Reçu de paiement");
    expect(r.lignes.at(-2)).toEqual(["Somme reçue", "300,00 €"]);
    expect(r.lignes.at(-1)).toEqual(["Reste dû", "350,00 €"]);
    expect(r.texte).not.toContain("donne quittance");
    expect(r.texte).toContain("ne vaut pas quittance");
    expect(r.nomFichier).toBe("recu-2026-11.pdf");
  });
  it("accorde « de » et « d' » selon le mois", () => {
    const pour = (debut: string, fin: string) => composerQuittance({ ...base, periodeDebut: debut, periodeFin: fin, payeCents: 65000, statut: "paye" }).texte;
    expect(pour("2026-11-01", "2026-11-30")).toContain("pour la période de novembre 2026");
    expect(pour("2026-10-01", "2026-10-31")).toContain("pour la période d'octobre 2026");
    expect(pour("2026-04-01", "2026-04-30")).toContain("pour la période d'avril 2026");
    expect(pour("2026-03-15", "2026-03-31")).toContain("pour la période du 15 au 31 mars 2026");
  });
  it("rien de reçu : aucun document", () => {
    expect(() => composerQuittance({ ...base, payeCents: 0, statut: "en_retard" })).toThrow();
  });
  it("forfait de charges : le libellé suit le bail", () => {
    const q = composerQuittance({ ...base, payeCents: 65000, statut: "paye", modeCharges: "forfait" });
    expect(q.lignes[1][0]).toBe("Forfait de charges");
  });
});

import { composerLettreRevision } from "../revision";
import { CATEGORIES_DEPENSE, libelleCategorie } from "../depenses";

describe("lettre de révision du loyer", () => {
  const lettre = composerLettreRevision({
    bailleur: "Alice Martin", locataire: "Mme Camille Durand", logement: "12 rue des Lilas, 69003 Lyon",
    trimestre: 3, anneeAncienne: 2024, anneeNouvelle: 2025, indiceAncien: 144.51, indiceNouveau: 145.77,
    ancienLoyerCents: 50700, nouveauLoyerCents: 51142, chargesCents: 5000, demandeeLe: "2026-11-27", faitLe: "2026-11-27",
  });
  it("donne le calcul, les deux indices et le nouveau loyer", () => {
    expect(lettre.titre).toBe("Révision annuelle du loyer");
    expect(lettre.paragraphes.join(" ")).toContain("3e trimestre 2025 : 145,77");
    expect(lettre.paragraphes.join(" ")).toContain("3e trimestre 2024 : 144,51");
    expect(lettre.paragraphes.join(" ")).toContain("507,00 € × 145,77 ÷ 144,51 = 511,42 €");
    expect(lettre.lignes).toEqual([["Nouveau loyer hors charges", "511,42 €"], ["Provision pour charges", "50,00 €"], ["Total mensuel", "561,42 €"]]);
  });
  it("rappelle que la révision ne vaut que pour l'avenir", () => {
    expect(lettre.paragraphes.join(" ")).toContain("à compter du 27 novembre 2026");
    expect(lettre.nomFichier).toBe("revision-loyer-2026-11-27.pdf");
  });
  it("1er trimestre s'écrit « 1er »", () => {
    expect(composerLettreRevision({ ...{
      bailleur: "A", locataire: "B", logement: "C", anneeAncienne: 2025, anneeNouvelle: 2026, indiceAncien: 140, indiceNouveau: 146.6,
      ancienLoyerCents: 60000, nouveauLoyerCents: 62829, chargesCents: 0, demandeeLe: "2026-05-01", faitLe: "2026-05-01" }, trimestre: 1,
    }).paragraphes.join(" ")).toContain("1er trimestre 2026");
  });
});

describe("catégories de dépenses", () => {
  it("chaque catégorie de la base a son libellé, rangé dans un groupe", () => {
    const codes = CATEGORIES_DEPENSE.flatMap((g) => g.categories.map((c) => c.code));
    expect(codes.sort()).toEqual(["assurance", "autre_deductible", "autre_recuperable", "consommations_communes", "copropriete",
      "entretien_recuperable", "gestion", "interets_emprunt", "non_deductible", "taxe_fonciere", "teom", "travaux"]);
    expect(libelleCategorie("teom")).toBe("Taxe d'enlèvement des ordures ménagères");
  });
});

import { composerCrg } from "../crg";

describe("compte rendu de gestion", () => {
  const base = {
    numero: 3, mandatNumero: 12, proprietaire: "M. Paul Dupont", periodeDebut: "2026-10-01", periodeFin: "2026-10-31", faitLe: "2026-11-27",
    encaisseCents: 136000, depotsGarantieCents: 50000, honorairesHtCents: 9520, tvaCents: 1904, depensesCents: 42000, netCents: 82576, reversementCents: 82576,
    tauxHonoraires: 7, tauxTva: 20,
    encaissements: [{ date: "2026-10-01", lot: "Lot 1", locataire: "Léa Martin", montant_cents: 50000 }, { date: "2026-10-04", lot: "Lot 2", locataire: "Tom Petit", montant_cents: 86000 }],
    depenses: [{ date: "2026-10-11", lot: "Lot 2", libelle: "Remplacement du chauffe-eau", montant_cents: 42000 }],
  };
  it("présente les encaissements, les honoraires, les dépenses et le net à reverser", () => {
    const c = composerCrg(base);
    expect(c.titre).toBe("Compte rendu de gestion n° 3");
    expect(c.lignes).toEqual([
      ["Loyers et charges encaissés", "1 360,00 €"], ["Honoraires de gestion (7 % HT)", "−95,20 €"], ["TVA sur honoraires (20 %)", "−19,04 €"],
      ["Dépenses payées pour votre compte", "−420,00 €"], ["Total à vous reverser", "825,76 €"],
    ]);
    expect(c.paragraphes.join(" ")).toContain("Mandat n° 12");
    expect(c.paragraphes.join(" ")).toContain("du 1er au 31 octobre 2026".replace("du 1er au 31 octobre 2026", "octobre 2026"));
    expect(c.paragraphes.join(" ")).toContain("4 octobre 2026, Lot 2, Tom Petit : 860,00 €");
    expect(c.paragraphes.join(" ")).toContain("Remplacement du chauffe-eau : 420,00 €");
    expect(c.paragraphes.join(" ")).toContain("Dépôts de garantie reçus sur la période : 500,00 €");
    expect(c.nomFichier).toBe("crg-3-2026-10.pdf");
  });
  it("mandat débiteur : rien à reverser, le solde est annoncé", () => {
    const c = composerCrg({ ...base, depensesCents: 900000, netCents: -775424, reversementCents: 0 });
    expect(c.lignes.at(-1)).toEqual(["Total : solde débiteur, reporté", "−7 754,24 €"]);
  });
  it("cotisation GLI : une ligne de plus, seulement s'il y en a une", () => {
    const c = composerCrg({ ...base, gliCents: 2150, netCents: 80426, reversementCents: 80426 });
    expect(c.lignes.at(-2)).toEqual(["Garantie des loyers impayés", "−21,50 €"]);
    expect(composerCrg(base).lignes).toHaveLength(5);
  });
  it("taux à décimales écrit à la française", () => {
    expect(composerCrg({ ...base, tauxHonoraires: 5.5 }).lignes[1][0]).toBe("Honoraires de gestion (5,5 % HT)");
  });
});

import { ibanValide, masquerIban, normaliserIban } from "../iban";
import { chiffrer, dechiffrer } from "../chiffrement";
import { prelevementsXml, virementsXml, texteSepa } from "../sepa";

describe("IBAN", () => {
  it("valide la clé de contrôle (modulo 97)", () => {
    expect(ibanValide("FR76 3000 6000 0112 3456 7890 189")).toBe(true);
    expect(ibanValide("fr7630006000011234567890189")).toBe(true);
    expect(ibanValide("DE89 3704 0044 0532 0130 00")).toBe(true);
    expect(ibanValide("FR76 3000 6000 0112 3456 7890 188")).toBe(false);
    expect(ibanValide("FR76")).toBe(false);
    expect(ibanValide("")).toBe(false);
  });
  it("normalise et masque", () => {
    expect(normaliserIban(" fr76 3000 6000 0112 3456 7890 189 ")).toBe("FR7630006000011234567890189");
    expect(masquerIban("FR7630006000011234567890189")).toBe("FR76 •••• •••• 0189");
  });
});

describe("chiffrement des IBAN", () => {
  const cle = "0".repeat(64);
  it("chiffre et déchiffre, avec un résultat différent à chaque fois", () => {
    const a = chiffrer("FR7630006000011234567890189", cle), b = chiffrer("FR7630006000011234567890189", cle);
    expect(a).not.toBe(b);
    expect(a).not.toContain("FR76");
    expect(dechiffrer(a, cle)).toBe("FR7630006000011234567890189");
  });
  it("refuse une mauvaise clé, un texte altéré, une clé absente", () => {
    const c = chiffrer("secret", cle);
    expect(() => dechiffrer(c, "1".repeat(64))).toThrow();
    expect(() => dechiffrer(c.slice(0, -4) + "AAAA", cle)).toThrow();
    expect(() => chiffrer("secret", "")).toThrow(/CLE_CHIFFREMENT/);
  });
});

describe("fichiers SEPA", () => {
  const creancier = { nom: "Agence Inès & Fils", ics: "FR12ZZZ123456", iban: "FR7630006000011234567890189" };
  const ligne = { nom: "Léa Martin", iban: "DE89370400440532013000", rum: "QT-000001", dateSignature: "2026-10-01", montantCents: 86000, motif: "Loyer novembre 2026", reference: "ECH-1" };
  it("n'emploie que les caractères admis par les banques", () => {
    expect(texteSepa("Léa Müller & Cie <test> « ça »")).toBe("Lea Muller + Cie test ca");
    expect(texteSepa("x".repeat(100), 70)).toHaveLength(70);
  });
  it("prélèvements : pain.008, totaux de contrôle, mandat et créancier", () => {
    const xml = prelevementsXml({ creancier, dateExecution: "2026-12-05", reference: "PRLV-7", creeLe: "2026-11-27T10:00:00", lignes: [ligne, { ...ligne, nom: "Tom Petit", rum: "QT-000002", montantCents: 50050, reference: "ECH-2" }] });
    expect(xml).toContain("urn:iso:std:iso:20022:tech:xsd:pain.008.001.02");
    expect(xml.match(/<NbOfTxs>2<\/NbOfTxs>/g)).toHaveLength(2);
    expect(xml.match(/<CtrlSum>1360.50<\/CtrlSum>/g)).toHaveLength(2);
    expect(xml).toContain('<InstdAmt Ccy="EUR">860.00</InstdAmt>');
    expect(xml).toContain("<MndtId>QT-000001</MndtId>");
    expect(xml).toContain("<DtOfSgntr>2026-10-01</DtOfSgntr>");
    expect(xml).toContain("<Id>FR12ZZZ123456</Id>");
    expect(xml).toContain("<ReqdColltnDt>2026-12-05</ReqdColltnDt>");
    expect(xml).toContain("<Nm>Agence Ines + Fils</Nm>");
    expect(xml).toContain("<SeqTp>RCUR</SeqTp>");
    expect(xml).not.toMatch(/[éèàç&](?!amp;|lt;|gt;)/);
  });
  it("virements : pain.001, un paiement par bénéficiaire", () => {
    const xml = virementsXml({ donneur: { nom: "Agence Inès", iban: creancier.iban }, dateExecution: "2026-12-05", reference: "VIR-3", creeLe: "2026-11-27T10:00:00",
      lignes: [{ nom: "Paul Dupont", iban: "DE89370400440532013000", montantCents: 78776, motif: "CRG n° 1", reference: "CRG-1" }] });
    expect(xml).toContain("urn:iso:std:iso:20022:tech:xsd:pain.001.001.03");
    expect(xml).toContain("<CtrlSum>787.76</CtrlSum>");
    expect(xml).toContain('<InstdAmt Ccy="EUR">787.76</InstdAmt>');
    expect(xml).toContain("<ReqdExctnDt>2026-12-05</ReqdExctnDt>");
    expect(xml).toContain("<IBAN>DE89370400440532013000</IBAN>");
    expect(xml).toContain("<Ustrd>CRG n 1</Ustrd>");
  });
  it("refuse un fichier incohérent", () => {
    const base = { creancier, dateExecution: "2026-12-05", reference: "X", creeLe: "2026-11-27T10:00:00" };
    expect(() => prelevementsXml({ ...base, lignes: [] })).toThrow(/aucune/i);
    expect(() => prelevementsXml({ ...base, lignes: [{ ...ligne, iban: "FR7630006000011234567890188" }] })).toThrow(/IBAN/);
    expect(() => prelevementsXml({ ...base, lignes: [{ ...ligne, montantCents: 0 }] })).toThrow(/montant/i);
    expect(() => prelevementsXml({ ...base, creancier: { ...creancier, ics: "" }, lignes: [ligne] })).toThrow(/ICS/);
    expect(() => prelevementsXml({ ...base, lignes: [{ ...ligne, rum: "" }] })).toThrow(/mandat/i);
  });
});

import { composerRelance, LIBELLE_RELANCE } from "../relances";

describe("lettres de relance", () => {
  const base = { bailleur: "Alice Martin", locataire: "Mme Camille Durand", logement: "12 rue des Lilas, 69003 Lyon", resteCents: 130000, impayeDepuis: "2026-10-01", faitLe: "2026-11-27" };
  it("quatre niveaux, quatre titres", () => {
    expect([1, 2, 3, 4].map((n) => composerRelance({ ...base, niveau: n }).titre)).toEqual(["Rappel de loyer", "Second rappel de loyer", "Dernier rappel avant mise en demeure", "Mise en demeure de payer"]);
    expect(LIBELLE_RELANCE[4]).toBe("Mise en demeure");
  });
  it("chaque lettre donne le montant dû et la date du plus ancien impayé", () => {
    for (const n of [1, 2, 3, 4]) {
      const l = composerRelance({ ...base, niveau: n });
      expect(l.paragraphes.join(" ")).toContain("1 300,00 €");
      expect(l.paragraphes.join(" ")).toContain("1er octobre 2026");
      expect(l.lignes).toEqual([["Total restant dû", "1 300,00 €"]]);
    }
  });
  it("le ton monte d'un niveau à l'autre, la mise en demeure fixe un délai", () => {
    expect(composerRelance({ ...base, niveau: 1 }).paragraphes.join(" ")).toContain("sans doute d'un oubli");
    expect(composerRelance({ ...base, niveau: 3 }).paragraphes.join(" ")).toContain("lettre recommandée");
    expect(composerRelance({ ...base, niveau: 4 }).paragraphes.join(" ")).toContain("mets en demeure");
    expect(composerRelance({ ...base, niveau: 4 }).paragraphes.join(" ")).toContain("huit jours");
    expect(composerRelance({ ...base, niveau: 4 }).nomFichier).toBe("mise-en-demeure-2026-11-27.pdf");
    expect(composerRelance({ ...base, niveau: 4 }).mention).toBe("Fait le 27 novembre 2026. Lettre recommandée avec avis de réception.");
    expect(composerRelance({ ...base, niveau: 3 }).mention).toBe("Fait le 27 novembre 2026.");
  });
});

import { composerDecompte } from "../depart";

describe("décompte de sortie", () => {
  const base = {
    bailleur: "Alice Martin", locataire: "Mme Léa Martin", logement: "1 rue A, 69001 Lyon", faitLe: "2026-11-28",
    decompte: { depot_cents: 60000, avance_cents: 0, impayes_cents: 15000, retenues_cents: 20000, mois_retard: 0, majoration_cents: 0,
      restitution_cents: 25000, reste_du_cents: 0, date_sortie: "2026-10-31", date_limite: "2026-12-31", edl_conforme: false, date_restitution: "2026-11-28",
      retenues: [{ libelle: "Remplacement d'une vitre", montant_cents: 12000 }, { libelle: "Nettoyage", montant_cents: 8000 }] },
  };
  it("détaille le dépôt, les impayés, chaque retenue, et le montant rendu", () => {
    const d = composerDecompte(base);
    expect(d.titre).toBe("Décompte de sortie");
    expect(d.lignes).toEqual([
      ["Dépôt de garantie versé", "600,00 €"], ["Loyers et charges restant dus", "−150,00 €"],
      ["Remplacement d'une vitre", "−120,00 €"], ["Nettoyage", "−80,00 €"], ["Total restitué", "250,00 €"],
    ]);
    expect(d.paragraphes.join(" ")).toContain("31 octobre 2026");
    expect(d.nomFichier).toBe("decompte-sortie-2026-10-31.pdf");
  });
  it("retenues supérieures au dépôt : rien n'est rendu, le reste dû est annoncé", () => {
    const d = composerDecompte({ ...base, decompte: { ...base.decompte, impayes_cents: 65000, retenues_cents: 0, retenues: [], restitution_cents: 0, reste_du_cents: 5000 } });
    expect(d.lignes.at(-1)).toEqual(["Total restant dû par le locataire", "50,00 €"]);
  });
  it("restitution en retard : la majoration est ajoutée et expliquée", () => {
    const d = composerDecompte({ ...base, decompte: { ...base.decompte, impayes_cents: 0, retenues_cents: 0, retenues: [], mois_retard: 2, majoration_cents: 10000, restitution_cents: 70000 } });
    expect(d.lignes).toContainEqual(["Majoration pour restitution tardive (2 mois)", "100,00 €"]);
  });
  it("loyers payés d'avance : rendus avec le dépôt", () => {
    const d = composerDecompte({ ...base, decompte: { ...base.decompte, impayes_cents: 0, avance_cents: 30000, retenues_cents: 0, retenues: [], restitution_cents: 90000 } });
    expect(d.lignes).toContainEqual(["Loyers payés d'avance", "300,00 €"]);
  });
});

import { MODELES_ORIGINE, defautModele, remplirModele, variablesInconnues } from "../modeles";

describe("modèles de courriers", () => {
  const base = { bailleur: "Alice Martin", locataire: "Mme Camille Durand", logement: "12 rue des Lilas, 69003 Lyon", resteCents: 130000, impayeDepuis: "2026-10-01", faitLe: "2026-11-27" };
  it("les variables sont remplacées, une ligne vide sépare deux paragraphes", () => {
    expect(remplirModele("Bonjour {{locataire}},\nvous devez {{montant}}.\n\n\nCordialement, {{bailleur}}", { locataire: "Léa", montant: "10,00 €", bailleur: "Alice" }))
      .toEqual(["Bonjour Léa, vous devez 10,00 €.", "Cordialement, Alice"]);
  });
  it("une variable inconnue est signalée et laissée telle quelle", () => {
    expect(variablesInconnues("{{montant}} {{banque}} {{banque}} {{iban}}")).toEqual(["banque", "iban"]);
    expect(remplirModele("{{banque}}", {})).toEqual(["{{banque}}"]);
  });
  it("un modèle sans montant, sans titre ou avec une variable inconnue est refusé", () => {
    expect(defautModele({ titre: "Rappel", corps: "Pensez à votre loyer." })).toContain("{{montant}}");
    expect(defautModele({ titre: " ", corps: "{{montant}}" })).toContain("titre");
    expect(defautModele({ titre: "Rappel", corps: "{{montant}} {{banque}}" })).toContain("{{banque}}");
    expect(defautModele({ titre: "Rappel", corps: "x".repeat(4001) + "{{montant}}" })).toContain("4 000");
    expect(defautModele({ titre: "Rappel", corps: "Vous devez {{montant}}." })).toBeNull();
  });
  it("les textes d'origine sont eux-mêmes des modèles valables", () => {
    for (const m of Object.values(MODELES_ORIGINE)) expect(defautModele(m)).toBeNull();
  });
  it("une relance reprend le modèle du compte, sinon le texte d'origine", () => {
    const l = composerRelance({ ...base, niveau: 4, modele: { titre: "Dernier avis", corps: "Réglez {{montant}} dus depuis le {{depuis}}.\n\n{{bailleur}}, le {{date}}" } });
    expect(l.titre).toBe("Dernier avis");
    expect(l.paragraphes).toEqual(["Mme Camille Durand,", "Réglez 1 300,00 € dus depuis le 1er octobre 2026.", "Alice Martin, le 27 novembre 2026"]);
    expect(l.nomFichier).toBe("mise-en-demeure-2026-11-27.pdf");
    expect(composerRelance({ ...base, niveau: 4, modele: null }).titre).toBe("Mise en demeure de payer");
  });
});

import { blocAdresse } from "../adresse-postale";

describe("bloc adresse d'un courrier (AFNOR NF Z 10-011)", () => {
  it("nom, voie sans ponctuation, puis code postal et commune en capitales sans accent", () => {
    expect(blocAdresse("Mme Camille Durand", "12, rue des Lilas, 69003 Lyon")).toEqual(["Mme Camille Durand", "12 rue des Lilas", "69003 LYON"]);
    expect(blocAdresse("M. Hugo Petit", "Bât. B, 3 allée de l'Église, 42000 Saint-Étienne")).toEqual(["M. Hugo Petit", "Bât B", "3 allée de l'Église", "42000 SAINT ETIENNE"]);
  });
  it("jamais plus de 38 caractères par ligne ni plus de six lignes, la commune reste la dernière", () => {
    const b = blocAdresse("Mme Camille Durand et M. Alexandre de la Rochefoucauld-Montmorency", "Résidence A, Bâtiment B, Escalier C, Étage D, Porte E, 12 rue des Lilas, 69003 Lyon");
    expect(b.length).toBe(6);
    expect(b.every((l) => l.length <= 38)).toBe(true);
    expect(b[5]).toBe("69003 LYON");
  });
  it("une adresse sans code postal reste telle quelle", () => {
    expect(blocAdresse("Léa Martin", "Appartement Dupont")).toEqual(["Léa Martin", "Appartement Dupont"]);
  });
});

import { calculerFoncier, calculerMeuble, ecrituresEnCsv, parametre, totauxDepenses, type Bilan, type ParametreFiscal } from "../fiscal";

describe("aide à la déclaration des revenus locatifs", () => {
  const P: ParametreFiscal[] = [
    { code: "micro_foncier_plafond_cents", a_partir_de: 2020, valeur: 1500000, reference: "" },
    { code: "micro_foncier_abattement_pct", a_partir_de: 2020, valeur: 30, reference: "" },
    { code: "micro_bic_plafond_cents", a_partir_de: 2023, valeur: 7770000, reference: "" },
    { code: "micro_bic_abattement_pct", a_partir_de: 2023, valeur: 50, reference: "" },
    { code: "frais_gestion_forfait_cents", a_partir_de: 2020, valeur: 2000, reference: "" },
  ];
  const lot = (o: Partial<Bilan["lots"][number]>) => ({ lot_id: "l", designation: "A", meuble: false, loyers_cents: 0, charges_cents: 0, depenses: {}, ...o });
  const bilan = (lots: Bilan["lots"]): Bilan => ({ annee: 2026, lots, depenses_sans_logement: {} });

  it("un seuil s'applique à partir de son année, le plus récent l'emporte", () => {
    const p = [...P, { code: "micro_foncier_plafond_cents", a_partir_de: 2027, valeur: 1800000, reference: "" }];
    expect(parametre(p, "micro_foncier_plafond_cents", 2026)).toBe(1500000);
    expect(parametre(p, "micro_foncier_plafond_cents", 2028)).toBe(1800000);
    expect(parametre(p, "micro_foncier_plafond_cents", 2019)).toBeNull();
  });
  it("location nue, peu de charges : le micro-foncier retient 70 % des loyers et reste le plus favorable", () => {
    const f = calculerFoncier(bilan([lot({ loyers_cents: 720000, charges_cents: 60000, depenses: { taxe_fonciere: 80000, teom: 15000 } })]), P)!;
    expect(f.recettesCents).toBe(720000);                     // les charges reçues du locataire ne sont pas des recettes
    expect(f.micro).toMatchObject({ possible: true, imposableCents: 504000 });
    expect(f.reel.lignes).toEqual([{ ligne: "222", libelle: "Autres frais de gestion (forfait par local, 1 local)", cents: 2000 }, { ligne: "227", libelle: "Taxes foncières", cents: 80000 }]);
    expect(f.reel.resultatCents).toBe(638000);                // la TEOM, récupérable, n'est pas déduite
    expect(f.plusFavorable).toBe("micro");
  });
  it("de gros travaux : le régime réel passe devant, et peut donner un déficit", () => {
    const f = calculerFoncier(bilan([lot({ loyers_cents: 720000, depenses: { travaux: 900000, interets_emprunt: 100000 } })]), P)!;
    expect(f.reel.resultatCents).toBe(720000 - 900000 - 100000 - 2000);
    expect(f.plusFavorable).toBe("reel");
  });
  it("au-delà de 15 000 € de loyers, le micro-foncier n'est plus possible", () => {
    const f = calculerFoncier(bilan([lot({ loyers_cents: 900000 }), lot({ loyers_cents: 600001 })]), P)!;
    expect(f.micro.possible).toBe(false);
    expect(f.plusFavorable).toBe("reel");
    expect(calculerFoncier(bilan([lot({ loyers_cents: 1500000 })]), P)!.micro.possible).toBe(true);
  });
  it("meublé : les charges reçues comptent dans les recettes, abattement de 50 %", () => {
    const m = calculerMeuble(bilan([lot({ meuble: true, loyers_cents: 600000, charges_cents: 60000, depenses: { assurance: 20000, non_deductible: 5000 } })]), P)!;
    expect(m.recettesCents).toBe(660000);
    expect(m.micro).toMatchObject({ possible: true, imposableCents: 330000 });
    expect(m.chargesCents).toBe(20000);
    expect(calculerFoncier(bilan([lot({ meuble: true, loyers_cents: 1 })]), P)).toBeNull();
    expect(calculerMeuble(bilan([lot({ loyers_cents: 1 })]), P)).toBeNull();
  });
  it("dépenses d'un logement : la part récupérable est mise à part", () => {
    expect(totauxDepenses({ travaux: 20000, teom: 15000, entretien_recuperable: 5000 })).toEqual({ total: 40000, recuperable: 20000, proprietaire: 20000 });
  });
  it("export : point-virgule, virgule décimale, date française, guillemets si besoin", () => {
    const csv = ecrituresEnCsv([{ numero: 3, date_ecriture: "2026-01-05", journal: "BQ", compte: "512", compte_libelle: "Banque", libelle: "Loyer ; janvier", piece: null, debit_cents: 65000, credit_cents: 0 }]);
    expect(csv.split("\r\n")[1]).toBe('3;05/01/2026;BQ;512;Banque;"Loyer ; janvier";;650,00;0,00');
    expect(csv.startsWith("﻿Numéro;Date")).toBe(true);
  });
});

import { adresseValable, courrielQuittance, courrielRelance, nomExpediteur, reglageSmtp } from "../courriel";

describe("envoi des documents par e-mail", () => {
  it("quittance ou reçu : l'objet dit le document et la période", () => {
    const q = courrielQuittance({ bailleur: "Alice Martin", logement: "12 rue des Lilas, 69003 Lyon", periodeDebut: "2026-11-01", periodeFin: "2026-11-30", quittance: true });
    expect(q.objet).toBe("Votre quittance de loyer, novembre 2026");
    expect(q.texte).toContain("12 rue des Lilas, 69003 Lyon");
    expect(q.texte).toContain("Cordialement,\nAlice Martin");
    expect(courrielQuittance({ bailleur: "A", logement: "L", periodeDebut: "2026-11-01", periodeFin: "2026-11-30", quittance: false }).objet).toBe("Votre reçu de paiement, novembre 2026");
  });
  it("relance : l'objet reprend le titre de la lettre, le message donne la somme", () => {
    const r = courrielRelance({ bailleur: "Alice Martin", logement: "12 rue des Lilas", titre: "Rappel de loyer", resteCents: 65000 });
    expect(r.objet).toBe("Rappel de loyer");
    expect(r.texte).toContain("650,00 €");
  });
  it("l'adresse du destinataire est vérifiée", () => {
    expect(adresseValable("camille.durand@exemple.fr")).toBe(true);
    for (const a of ["", "camille", "a@b", "a b@c.fr", "a@b.fr\nBcc: x@y.fr"]) expect(adresseValable(a)).toBe(false);
  });
  it("le nom d'expéditeur ne peut pas casser un en-tête", () => {
    expect(nomExpediteur('Agence "Dupont"\r\nBcc: x@y.fr <z>')).toBe("Agence Dupont Bcc: x@y.fr z via Quittancio");
  });
  it("réglage SMTP : Hostinger et le port 465 par défaut, rien sans identifiants", () => {
    expect(reglageSmtp({})).toBeNull();
    expect(reglageSmtp({ SMTP_UTILISATEUR: "bonjour@exemple.fr" })).toBeNull();
    expect(reglageSmtp({ SMTP_UTILISATEUR: "bonjour@exemple.fr", SMTP_MOT_DE_PASSE: "x" })).toEqual({ hote: "smtp.hostinger.com", port: 465, utilisateur: "bonjour@exemple.fr", motDePasse: "x", expediteur: "bonjour@exemple.fr" });
    expect(reglageSmtp({ SMTP_UTILISATEUR: "u", SMTP_MOT_DE_PASSE: "x", SMTP_PORT: "587", SMTP_HOTE: "smtp.autre.fr", COURRIEL_EXPEDITEUR: "bonjour@exemple.fr" })).toMatchObject({ hote: "smtp.autre.fr", port: 587, expediteur: "bonjour@exemple.fr" });
  });
});

import { ErreurReleve, decoder, paiementSemblable, lireCamt, lireCsv, lireDate, lireMontant, lireOfx, lireReleve, proposer, type CandidatBail } from "../releve";

describe("lecture d'un relevé bancaire", () => {
  it("montants à la française et à l'anglaise", () => {
    expect(lireMontant("1 234,56")).toBe(123456);
    expect(lireMontant("1.234,56")).toBe(123456);
    expect(lireMontant("1,234.56")).toBe(123456);
    expect(lireMontant("650")).toBe(65000);
    expect(lireMontant("650,5")).toBe(65050);
    expect(lireMontant("-12,00")).toBe(-1200);
    expect(lireMontant("12,00-")).toBe(-1200);
    expect(lireMontant("(12,00)")).toBe(-1200);
    expect(lireMontant("+85,00 €")).toBe(8500);
    expect(lireMontant("750.00")).toBe(75000);          // export au point décimal : jamais 75 000 €
    expect(lireMontant("1234.56")).toBe(123456);
    expect(lireMontant("12")).toBe(1200);
    // Règle prudente de Collab : un séparateur seul est décimal, et plus de deux décimales ne se devinent pas.
    for (const x of ["1.234", "1,234", "", "abc", "12,345,6x", "--5", "1.2.3", "12,34,56"]) expect(lireMontant(x), x).toBeNull();
  });
  it("dates sous toutes leurs formes, et jamais une date impossible", () => {
    expect(lireDate("05/11/2026")).toBe("2026-11-05");
    expect(lireDate("5-11-26")).toBe("2026-11-05");
    expect(lireDate("2026-11-05")).toBe("2026-11-05");
    expect(lireDate("20261105")).toBe("2026-11-05");
    expect(lireDate("2026-11-05T10:00:00")).toBe("2026-11-05");
    expect(lireDate("31/02/2026")).toBeNull();
    expect(lireDate("Solde")).toBeNull();
  });
  it("CSV de banque : séparateur point-virgule, en-tête précédé d'un titre, crédit et débit séparés", () => {
    const csv = ["Compte courant;FR76 xxxx", "Solde au 30/11/2026;5 000,00", "", "Date;Libellé;Débit;Crédit", "03/11/2026;VIR SEPA DURAND CAMILLE LOYER NOVEMBRE;;650,00",
      "04/11/2026;PRLV EDF;75,40;", "05/11/2026;CHEQUE 1234;;1 200,50", "Total;;75,40;1 850,50"].join("\r\n");
    const r = lireCsv(csv);
    expect(r.format).toBe("csv");
    expect(r.lignes).toEqual([
      { date: "2026-11-03", libelle: "VIR SEPA DURAND CAMILLE LOYER NOVEMBRE", montantCents: 65000 },
      { date: "2026-11-05", libelle: "CHEQUE 1234", montantCents: 120050 },
    ]);
    expect(r.ignorees).toBe(1);                         // la ligne « Total »
  });
  it("CSV avec une seule colonne de montant signé, guillemets et virgule décimale", () => {
    const r = lireCsv('Date opération,Libellé,Montant\n"2026-11-03","Virement ""M. PETIT"", loyer","-12,00"\n2026-11-04,Virement PETIT,"650,00"');
    expect(r.lignes).toEqual([{ date: "2026-11-04", libelle: "Virement PETIT", montantCents: 65000 }]);
  });
  it("CSV sans colonne reconnaissable : message clair", () => {
    expect(() => lireCsv("a;b\n1;2")).toThrow(/Colonnes introuvables/);
  });
  it("QIF : date à l'apostrophe, bénéficiaire et mémo, crédits seulement", () => {
    const qif = "!Type:Bank\nD05/11'26\nT650.00\nPDURAND CAMILLE\nMLOYER NOVEMBRE\n^\nD06/11/2026\nT-75,40\nPEDF\n^\nD07/11/2026\nT1 200,50\nPCHEQUE\n^\n";
    expect(lireReleve(new TextEncoder().encode(qif)).lignes).toEqual([
      { date: "2026-11-05", libelle: "DURAND CAMILLE LOYER NOVEMBRE", montantCents: 65000 },
      { date: "2026-11-07", libelle: "CHEQUE", montantCents: 120050 },
    ]);
    expect(lireReleve(new TextEncoder().encode(qif)).format).toBe("qif");
  });
  it("OFX : seuls les crédits sont gardés", () => {
    const ofx = "OFXHEADER:100\n<OFX><STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261103120000<TRNAMT>650.00<NAME>DURAND CAMILLE<MEMO>LOYER NOV</STMTTRN>" +
      "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261104<TRNAMT>-75.40<NAME>EDF</STMTTRN></OFX>";
    expect(lireOfx(ofx).lignes).toEqual([{ date: "2026-11-03", libelle: "DURAND CAMILLE LOYER NOV", montantCents: 65000 }]);
  });
  it("CAMT.053 : crédit avec le nom du payeur et le motif", () => {
    const xml = `<Document xmlns="urn:iso:std:camt.053.001.02"><BkToCstmrStmt><Stmt>
      <Ntry><Amt Ccy="EUR">650.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-11-03</Dt></BookgDt>
        <NtryDtls><TxDtls><RltdPties><Dbtr><Nm>CAMILLE DURAND</Nm></Dbtr></RltdPties><RmtInf><Ustrd>LOYER NOVEMBRE &amp; CHARGES</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
      <Ntry><Amt Ccy="EUR">75.40</Amt><CdtDbtInd>DBIT</CdtDbtInd><BookgDt><Dt>2026-11-04</Dt></BookgDt></Ntry>
      </Stmt></BkToCstmrStmt></Document>`;
    expect(lireCamt(xml).lignes).toEqual([{ date: "2026-11-03", libelle: "CAMILLE DURAND LOYER NOVEMBRE & CHARGES", montantCents: 65000 }]);
  });
  it("le format est reconnu tout seul, l'encodage Windows-1252 aussi, et les fichiers trop gros ou vides sont refusés", () => {
    expect(lireReleve(new TextEncoder().encode("Date;Montant\n03/11/2026;10,00")).format).toBe("csv");
    const latin = Uint8Array.from([..."Date;Libellé;Montant\n03/11/2026;Loyer ".split("").map((c) => (c === "é" ? 0xe9 : c.charCodeAt(0))), ..."éric;10,00".split("").map((c) => (c === "é" ? 0xe9 : c.charCodeAt(0)))]);
    expect(decoder(latin)).toContain("Libellé");
    expect(lireReleve(latin).lignes[0].libelle).toBe("Loyer éric");
    expect(() => lireReleve(new Uint8Array(0))).toThrow(ErreurReleve);
    expect(() => lireReleve(new Uint8Array(2_000_001))).toThrow(/2 Mo/);
  });
});

describe("alerte de doublon avec une saisie à la main", () => {
  const l = { date: "2026-11-05", libelle: "VIR DURAND", montantCents: 65000 };
  const p = (id: string, date: string, montantCents = 65000) => ({ id, bailId: "a", montantCents, date });
  it("même somme à trois jours près : signalé, le plus proche d'abord", () => {
    expect(paiementSemblable(l, [p("x", "2026-11-08"), p("y", "2026-11-04")], new Set())?.id).toBe("y");
    expect(paiementSemblable(l, [p("x", "2026-11-08")], new Set())?.id).toBe("x");
  });
  it("autre somme, quatre jours d'écart ou paiement déjà rattaché à un relevé : pas d'alerte", () => {
    expect(paiementSemblable(l, [p("x", "2026-11-09")], new Set())).toBeNull();
    expect(paiementSemblable(l, [p("x", "2026-11-05", 65001)], new Set())).toBeNull();
    expect(paiementSemblable(l, [p("x", "2026-11-05")], new Set(["x"]))).toBeNull();
  });
});

describe("rapprochement d'une entrée d'argent avec une location", () => {
  const baux: CandidatBail[] = [
    { bailId: "a", designation: "T2", locataires: "Camille Durand", mensualiteCents: 65000, soldeCents: 65000 },
    { bailId: "b", designation: "Studio", locataires: "Hugo Petit", mensualiteCents: 45000, soldeCents: 0 },
    { bailId: "c", designation: "T3", locataires: "Léa Durand", mensualiteCents: 65000, soldeCents: 0 },
  ];
  const l = (libelle: string, montantCents: number) => ({ date: "2026-11-03", libelle, montantCents });
  it("nom et montant concordent : proposition sûre", () => {
    expect(proposer(l("VIR SEPA CAMILLE DURAND LOYER", 65000), baux)).toEqual({ bailId: "a", sur: "nom et montant" });
  });
  it("les accents et la casse ne gênent pas", () => {
    expect(proposer(l("virement LEA durand", 65000), baux)).toEqual({ bailId: "c", sur: "nom et montant" });
  });
  it("un nom partagé par deux locataires ne suffit pas : le montant tranche, ou rien", () => {
    expect(proposer(l("DURAND", 12345), baux)).toBeNull();
    expect(proposer(l("DURAND", 65000), baux)).toBeNull();      // deux Durand à 650 €, le libellé ne dit pas lequel
  });
  it("nom seul : à confirmer", () => {
    expect(proposer(l("PETIT HUGO", 40000), baux)).toEqual({ bailId: "b", sur: "nom" });
  });
  it("montant seul : proposé seulement s'il n'y a pas d'ambiguïté", () => {
    expect(proposer(l("CHEQUE 4521", 45000), baux)).toEqual({ bailId: "b", sur: "montant" });
    expect(proposer(l("CHEQUE 4521", 65000), baux)).toBeNull();
  });
  it("le montant d'un solde dû compte aussi (paiement en retard de deux mois)", () => {
    const b = [{ bailId: "z", designation: "X", locataires: "Zoé Martin", mensualiteCents: 50000, soldeCents: 100000 }];
    expect(proposer(l("MARTIN", 100000), b)).toEqual({ bailId: "z", sur: "nom et montant" });
  });
  it("les mots banals ne comptent pas comme un nom", () => {
    expect(proposer(l("VIREMENT LOYER", 12345), [{ bailId: "x", designation: "", locataires: "Loyer Virement", mensualiteCents: 1, soldeCents: 0 }])).toBeNull();
  });
});

import { generateKeyPairSync, createVerify } from "node:crypto";
import { adresseIpVisiteur, construireJwt, dateDepartSynchro, echeanceConsentement, entetesPsu, etatConnexion, joursRestants, lireBanques, lireComptes, lireErreurAgregateur, lireOperations, normaliserPem, typeUtilisateur } from "../open-banking";

describe("open banking : règles pures", () => {
  it("le jeton est signé en RS256 avec la clé de l'application, valable une heure", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
    const jwt = construireJwt("app-123", pem, 1_800_000_000);
    const [h, p, s] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ typ: "JWT", alg: "RS256", kid: "app-123" });
    expect(JSON.parse(Buffer.from(p, "base64url").toString())).toEqual({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: 1_800_000_000, exp: 1_800_003_600 });
    expect(createVerify("RSA-SHA256").update(`${h}.${p}`).verify(publicKey, Buffer.from(s, "base64url"))).toBe(true);
    expect(normaliserPem("-----BEGIN-----\\nabc\\n-----END-----")).toBe("-----BEGIN-----\nabc\n-----END-----");
  });
  it("le consentement dure ce que la banque autorise (180 jours au plus), 90 sans indication ; on prévient deux semaines avant", () => {
    const t = new Date("2026-11-29T10:00:00Z");
    expect(echeanceConsentement(t).toISOString()).toBe("2027-02-26T10:00:00.000Z");                       // 90 jours, moins une journée de marge
    expect(echeanceConsentement(t, 180 * 86_400).toISOString()).toBe("2027-05-27T10:00:00.000Z");          // 180 jours
    expect(echeanceConsentement(t, 400 * 86_400).toISOString()).toBe("2027-05-27T10:00:00.000Z");          // jamais au-delà de 180
    expect(echeanceConsentement(t, 30 * 86_400).toISOString()).toBe("2026-12-28T10:00:00.000Z");           // une banque plus stricte
    expect(echeanceConsentement(t, 3600).toISOString()).toBe("2026-11-30T10:00:00.000Z");                  // au moins un jour
    expect(joursRestants("2026-12-09T10:00:00Z", t)).toBe(10);
    expect(etatConnexion({ statut: "active", valide_jusqu_au: "2027-02-26T10:00:00Z", derniere_erreur: null }, t)).toMatchObject({ ton: "ok", renouveler: false });
    expect(etatConnexion({ statut: "active", valide_jusqu_au: "2026-12-09T10:00:00Z", derniere_erreur: null }, t)).toMatchObject({ ton: "alerte", renouveler: true, libelle: "Autorisation à renouveler dans 10 jours" });
    expect(etatConnexion({ statut: "active", valide_jusqu_au: "2026-11-28T10:00:00Z", derniere_erreur: null }, t)).toMatchObject({ ton: "bloquant", renouveler: true });
    expect(etatConnexion({ statut: "expiree", valide_jusqu_au: "2027-02-27T10:00:00Z", derniere_erreur: null }, t).renouveler).toBe(true);
    expect(etatConnexion({ statut: "active", valide_jusqu_au: "2027-02-27T10:00:00Z", derniere_erreur: "x" }, t)).toMatchObject({ ton: "alerte", libelle: "Dernière lecture en échec" });
  });
  it("première lecture : 90 jours ; ensuite, on repart de la dernière réussite avec trois jours de recouvrement", () => {
    const t = new Date("2026-11-29T10:00:00Z");
    expect(dateDepartSynchro(null, t)).toBe("2026-08-31");
    expect(dateDepartSynchro("2026-11-28T06:00:00Z", t)).toBe("2026-11-25");
  });
  it("une agence demande l'accès « business » si la banque le propose", () => {
    expect(typeUtilisateur(["personal", "business"], true)).toBe("business");
    expect(typeUtilisateur(["personal", "business"], false)).toBe("personal");
    expect(typeUtilisateur(["personal"], true)).toBe("personal");
    expect(typeUtilisateur(undefined, true)).toBe("personal");
  });
  it("liste de banques triée, avec la durée de consentement et les en-têtes exigés ; entrées sans nom écartées", () => {
    const l = lireBanques({ aspsps: [{ name: "Zèbre Banque", country: "FR", psu_types: ["personal"], maximum_consent_validity: 15552000, required_psu_headers: ["Psu-Ip-Address", "Psu-User-Agent"] },
      { name: "Alpha", country: "FR", logo: "https://x/y.png" }, { country: "FR" }] });
    expect(l.map((b) => b.nom)).toEqual(["Alpha", "Zèbre Banque"]);
    expect(l[1]).toMatchObject({ consentementMaxS: 15552000, psuRequis: ["Psu-Ip-Address", "Psu-User-Agent"] });
    expect(l[0]).toMatchObject({ consentementMaxS: null, psuRequis: [] });
    expect(lireBanques(null)).toEqual([]);
  });
  it("en-têtes de l'utilisateur : tous ceux qu'exige la banque, sinon aucun", () => {
    const v = { ip: "203.0.113.7", userAgent: "Mozilla/5.0", acceptLanguage: "fr-FR" };
    expect(entetesPsu(["Psu-Ip-Address", "Psu-User-Agent"], v)).toEqual({ "Psu-Ip-Address": "203.0.113.7", "Psu-User-Agent": "Mozilla/5.0", "Psu-Accept-language": "fr-FR" });
    expect(entetesPsu([], v)).not.toBeNull();                                         // rien d'exigé : on donne ce que l'on a, c'est une lecture « en ligne »
    expect(entetesPsu(["psu-ip-address"], v)).not.toBeNull();                         // casse ignorée
    expect(entetesPsu(["Psu-Ip-Address", "Psu-Geo-Location"], v)).toBeNull();         // exigé mais introuvable : tout ou rien
    expect(entetesPsu(["Psu-Ip-Address"], {})).toBeNull();
    expect(adresseIpVisiteur({ get: (n) => (n === "x-forwarded-for" ? "203.0.113.7, 10.0.0.1" : null) })).toBe("203.0.113.7");
    expect(adresseIpVisiteur({ get: () => null })).toBeUndefined();
  });
  it("erreurs de l'agrégateur dites en clair, sans reprendre le texte de la banque", () => {
    expect(lireErreurAgregateur(401, "EXPIRED_SESSION")).toMatchObject({ autorisationPerdue: true });
    expect(lireErreurAgregateur(403, "REVOKED_SESSION").autorisationPerdue).toBe(true);
    expect(lireErreurAgregateur(429, "ASPSP_RATE_LIMIT_EXCEEDED")).toMatchObject({ autorisationPerdue: false, message: "Votre banque limite le nombre de lectures automatiques par jour : nouvelle tentative plus tard." });
    expect(lireErreurAgregateur(429, null).message).toContain("limite");
    expect(lireErreurAgregateur(422, "WRONG_TRANSACTIONS_PERIOD").message).toContain("Reconnectez");
    expect(lireErreurAgregateur(500, "ASPSP_ERROR")).toMatchObject({ autorisationPerdue: false, message: "Votre banque n'a pas pu être lue (erreur 500, ASPSP_ERROR). Nouvelle tentative plus tard." });
  });
  it("comptes : identifiant, nom et quatre derniers chiffres de l'IBAN seulement", () => {
    expect(lireComptes({ accounts: [{ uid: "u1", account_id: { iban: "FR76 3000 6000 0112 3456 7890 189" }, name: "Compte courant" }, "u2", { name: "sans uid" }] }))
      .toEqual([{ hash: null, uid: "u1", nom: "Compte courant", iban_fin: "0189" }, { hash: null, uid: "u2", nom: null, iban_fin: null }]);
    expect(lireComptes({ accounts: [{ uid: "u1", identification_hash: "h-immuable" }] })[0].hash).toBe("h-immuable");
  });
  it("opérations : crédits comptabilisés seulement, libellé avec le donneur d'ordre, suite de la pagination", () => {
    const page = lireOperations({
      continuation_key: "page2",
      transactions: [
        { credit_debit_indicator: "CRDT", status: "BOOK", booking_date: "2026-11-03", transaction_amount: { amount: "650.00", currency: "EUR" }, debtor: { name: "CAMILLE DURAND" }, remittance_information: ["LOYER NOVEMBRE"] },
        { credit_debit_indicator: "DBIT", status: "BOOK", booking_date: "2026-11-03", transaction_amount: { amount: "75.40" } },
        { credit_debit_indicator: "CRDT", status: "PDNG", booking_date: "2026-11-04", transaction_amount: { amount: "300.00" } },
        { credit_debit_indicator: "CRDT", status: "BOOK", booking_date: "pas une date", transaction_amount: { amount: "10.00" } },
        { credit_debit_indicator: "CRDT", booking_date: "2026-11-05", transaction_amount: { amount: "1.234" } },
        { credit_debit_indicator: "CRDT", value_date: "2026-11-06", transaction_amount: { amount: "45.5" } },
      ],
    });
    expect(page.lignes).toEqual([
      { date: "2026-11-03", libelle: "CAMILLE DURAND LOYER NOVEMBRE", montantCents: 65000 },
      { date: "2026-11-06", libelle: "Virement reçu", montantCents: 4550 },
    ]);
    expect(page.suite).toBe("page2");
    expect(page.ignorees).toBe(2);                       // date illisible, montant à trois décimales : jamais devinés
    expect(lireOperations({}).suite).toBeNull();
    // La référence d'opération (propre à un compte) identifie la ligne d'une lecture à l'autre.
    const avecRef = lireOperations({ transactions: [{ credit_debit_indicator: "CRDT", status: "BOOK", booking_date: "2026-11-03", transaction_amount: { amount: "10.00" }, entry_reference: "R1" }] }, "hash-compte");
    expect(avecRef.lignes[0].reference).toBe("hash-compte:R1");
    expect(lireOperations({ transactions: [{ credit_debit_indicator: "CRDT", status: "BOOK", booking_date: "2026-11-03", transaction_amount: { amount: "10.00" }, entry_reference: "R1" }] }).lignes[0].reference).toBeUndefined();
  });
});

import { courrielAvis, courrielEspace, formaterIban } from "../courriel";

describe("avis d'échéance et lien de l'espace locataire", () => {
  const base = { bailleur: "Alice Martin", logement: "12 rue des Lilas, 69003 Lyon", periodeDebut: "2026-12-01", periodeFin: "2026-12-31", dateEcheance: "2026-12-01", loyerCents: 60000, chargesCents: 5000, resteCents: 65000 };
  it("l'IBAN se lit par groupes de quatre", () => {
    expect(formaterIban("fr76 3000600001123456789001 89")).toBe("FR76 3000 6000 0112 3456 7890 0189");
  });
  it("l'avis dit la somme, la date limite, le logement et où virer", () => {
    const m = courrielAvis({ ...base, paiement: { titulaire: "Alice Martin", iban: "FR7630006000011234567890189" } });
    expect(m.objet).toBe("Avis d'échéance : loyer de décembre 2026, 650,00 € à régler avant le 1er décembre 2026");
    expect(m.texte).toContain("(loyer 600,00 € et charges 50,00 €)");
    expect(m.texte).toContain("12 rue des Lilas, 69003 Lyon");
    expect(m.texte).toContain("IBAN : FR76 3000 6000 0112 3456 7890 189");
    expect(m.texte).toContain("Référence à indiquer : Loyer décembre 2026");
    expect(m.texte).toContain("Si vous avez déjà payé, ne tenez pas compte de ce message.");
  });
  it("sans compte renseigné, l'avis part quand même, sans bloc de paiement ; sans charges, pas de détail", () => {
    const m = courrielAvis({ ...base, chargesCents: 0, resteCents: 60000, paiement: null });
    expect(m.texte).not.toContain("IBAN");
    expect(m.texte).not.toContain("(loyer");
    expect(m.texte).toContain("Il vous reste 600,00 € à payer.");
  });
  it("le lien de l'espace est dans l'e-mail, avec la consigne de ne pas le transmettre", () => {
    const m = courrielEspace({ bailleur: "Alice Martin", lien: "https://quittancio.fr/espace/abc" });
    expect(m.objet).toBe("Alice Martin vous ouvre votre espace locataire");
    expect(m.texte).toContain("https://quittancio.fr/espace/abc");
    expect(m.texte).toContain("ne le transmettez pas");
  });
});

import { CATEGORIES, PDF_MAX_OCTETS, formaterTaille, nomDeFichier, verifierPdf } from "../depot-pdf";

describe("espace de documents : PDF légers", () => {
  const pdf = (corps = "") => new TextEncoder().encode(`%PDF-1.4\n${corps}\n%%EOF\n`);
  it("un PDF simple est accepté, avec son empreinte", () => {
    const v = verifierPdf(pdf("1 0 obj << /Type /Catalog >> endobj"), "Bail Durand.pdf");
    expect(v).toMatchObject({ ok: true, nom: "Bail Durand.pdf" });
    expect(v.ok && v.empreinte).toMatch(/^[0-9a-f]{64}$/);
  });
  it("un fichier qui n'est pas un PDF est refusé, même nommé .pdf", () => {
    expect(verifierPdf(new TextEncoder().encode("bonjour"), "x.pdf")).toEqual({ ok: false, erreur: "Seuls les fichiers PDF sont acceptés. Ce fichier n'en est pas un." });
    expect(verifierPdf(new Uint8Array(0), "x.pdf")).toMatchObject({ ok: false, erreur: "Ce fichier est vide." });
  });
  it("plus de 2 Mo : refusé avec le moyen d'alléger", () => {
    const gros = new Uint8Array(PDF_MAX_OCTETS + 1); gros.set(pdf().subarray(0, 5));
    const v = verifierPdf(gros, "scan.pdf");
    expect(v.ok).toBe(false);
    expect(!v.ok && v.erreur).toContain("2 Mo au plus");
    const pile = new Uint8Array(PDF_MAX_OCTETS); pile.set(pdf().subarray(0, 5));
    expect(verifierPdf(pile, "limite.pdf").ok).toBe(true);
  });
  it("un contenu actif (script, lancement, fichier intégré) est refusé", () => {
    for (const actif of ["/S /JavaScript /JS (app.alert(1))", "/Launch /Win", "/EmbeddedFile", "/RichMedia"]) {
      const v = verifierPdf(pdf(actif), "piege.pdf");
      expect(v.ok, actif).toBe(false);
    }
    expect(verifierPdf(pdf("/OpenAction [1 0 R /Fit] /JSON"), "ok.pdf").ok).toBe(true);   // une action d'ouverture de page n'est pas du contenu actif
  });
  it("nom de fichier : sans chemin ni caractère de contrôle, avec l'extension .pdf, 200 caractères au plus", () => {
    expect(nomDeFichier("C:\\Users\\moi\\Bail  Durand.PDF")).toBe("Bail Durand.PDF");
    expect(nomDeFichier("../../etc/passwd")).toBe("passwd.pdf");
    expect(nomDeFichier("a\u0000b\nc")).toBe("abc.pdf");
    expect(nomDeFichier("   ")).toBe("document.pdf");
    expect(nomDeFichier("x".repeat(500)).length).toBe(200);
  });
  it("tailles lisibles, types de documents", () => {
    expect([15, 1024, 12 * 1024, 1572864, 2097152].map(formaterTaille)).toEqual(["15 o", "1 Ko", "12 Ko", "1,5 Mo", "2 Mo"]);
    expect(CATEGORIES.map((c) => c.code)).toEqual(["bail", "etat_des_lieux", "assurance", "diagnostic", "facture", "courrier", "autre"]);
  });
});

import { formaterTaille as tailleLisible } from "../taille";
describe("taille lisible, côté navigateur comme côté serveur", () => {
  it("même résultat des deux côtés", () => { expect(tailleLisible(1572864)).toBe(formaterTaille(1572864)); });
});

import { empreinteSha256, lireMessage, signerMessage, verifierSignature } from "../liaison";

describe("liaison avec Signabail et Constatio : messages signés", () => {
  const corps = JSON.stringify({ id: "x" });
  const t0 = 1_800_000_000_000;
  it("une signature valide se vérifie, avec le même format que Signabail et Constatio", () => {
    const e = signerMessage("secret", corps, t0);
    expect(e).toMatch(/^t=1800000000,v1=[0-9a-f]{64}$/);
    expect(verifierSignature("secret", e, corps, t0)).toBe(true);
    expect(verifierSignature("secret", e, corps, t0 + 299_000)).toBe(true);
  });
  it("un mauvais secret, un corps modifié, un message trop ancien ou une signature absente sont refusés", () => {
    const e = signerMessage("secret", corps, t0);
    expect(verifierSignature("autre", e, corps, t0)).toBe(false);
    expect(verifierSignature("secret", e, corps + " ", t0)).toBe(false);
    expect(verifierSignature("secret", e, corps, t0 + 301_000)).toBe(false);       // rejeu d'un message intercepté
    expect(verifierSignature("secret", e, corps, t0 - 301_000)).toBe(false);
    expect(verifierSignature("secret", null, corps, t0)).toBe(false);
    expect(verifierSignature("", e, corps, t0)).toBe(false);
    expect(verifierSignature("secret", "t=abc,v1=zz", corps, t0)).toBe(false);
    expect(verifierSignature("secret", `t=1800000000,v1=${"0".repeat(64)}`, corps, t0)).toBe(false);
  });
  const message = (o: Record<string, unknown> = {}) => ({
    id: "signabail-bail-signe-1", source: "signabail", type: "bail.signe", test: false, compte: { id: "ws-1", email: "Alice@Exemple.fr" },
    logement: { adresse: " 12 rue des Lilas ", code_postal: "69003" }, locataires: [{ nom: "Durand" }, { nom: "  " }, { prenom: "sans nom" }],
    document: { nom: "Bail.pdf", pdf_base64: "JVBERi0xLjQK" }, ...o,
  });
  it("un message correct est lu, nettoyé, avec l'adresse en minuscules", () => {
    const r = lireMessage(message());
    expect(r.ok && r.message).toMatchObject({ id: "signabail-bail-signe-1", compte: { id: "ws-1", email: "alice@exemple.fr" }, logement: { adresse: "12 rue des Lilas", code_postal: "69003" }, locataires: [{ nom: "Durand" }], test: false });
  });
  it("source, type, identifiant, adresse e-mail et document sont obligatoires et contrôlés", () => {
    for (const [motif, m] of [["source", message({ source: "autre" })], ["type", message({ type: "edl.termine" })], ["type", message({ source: "constatio", type: "bail.signe" })],
      ["id", message({ id: " " })], ["email", message({ compte: { id: "x", email: "pas-un-email" } })], ["document", message({ document: { nom: "x", pdf_base64: "pas du base64 !" } })],
      ["document", message({ document: { nom: "x" } })]] as const) {
      expect(lireMessage(m), motif).toEqual({ ok: false, motif });
    }
    expect(lireMessage(null)).toEqual({ ok: false, motif: "source" });
    expect(lireMessage(message({ source: "constatio", type: "edl.termine" })).ok).toBe(true);
  });
  it("les listes et les textes trop longs sont bornés", () => {
    const r = lireMessage(message({ locataires: Array.from({ length: 30 }, () => ({ nom: "x".repeat(500) })), logement: { adresse: "y".repeat(900) } }));
    expect(r.ok && r.message.locataires.length).toBe(10);
    expect(r.ok && r.message.locataires[0].nom.length).toBe(120);
    expect(r.ok && r.message.logement.adresse.length).toBe(200);
  });
  it("le bloc « reprise » (version 2) est lu, borné et ignoré hors d'un bail signé", () => {
    const reprise = { logement: { adresse: "12 rue des Lilas", reference_fiscale: "ab1234567890", surface_m2: 41.5, nb_pieces: 2.5 }, locataires: [{ nom: "Durand", prenom: "Camille", email: "c@exemple.fr" }, { prenom: "sans nom" }],
      bail: { type: "vide", date_debut: "2026-12-01", date_fin: "pas une date", loyer_cents: 65000, charges_cents: -5, depot_garantie_cents: 65000.5 } };
    const r = lireMessage(message({ reprise }));
    expect(r.ok && r.message.reprise).toMatchObject({ logement: { reference_fiscale: "ab1234567890", surface_m2: 41.5, nb_pieces: undefined }, locataires: [{ nom: "Durand", prenom: "Camille" }],
      bail: { date_debut: "2026-12-01", date_fin: undefined, loyer_cents: 65000, charges_cents: undefined, depot_garantie_cents: undefined } });
    expect(r.ok && r.message.reprise?.locataires.length).toBe(1);
    const sans = lireMessage(message());
    expect(sans.ok && sans.message.reprise).toBeNull();
    const edl = lireMessage(message({ source: "constatio", type: "edl.termine", reprise }));
    expect(edl.ok && edl.message.reprise).toBeNull();
  });
  it("l'empreinte est le SHA-256 du fichier", () => {
    expect(empreinteSha256(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("aide à la saisie des adresses", () => {
  it("lit les communes d'un code postal et ignore un code invalide", async () => {
    const urls: string[] = [];
    const chercher = async (u: string) => { urls.push(u); return [{ nom: "CAPENDU", code: "11064" }, { nom: 3 }, {}]; };
    expect(await communesDuCodePostal("11700", chercher)).toEqual(["CAPENDU"]);
    expect(urls[0]).toContain("codePostal=11700");
    expect(await communesDuCodePostal("117", chercher)).toEqual([]);
    expect(urls).toHaveLength(1);
  });
  it("lit les adresses proposées, sans doublon ni résultat incomplet, et limite au code postal connu", async () => {
    const urls: string[] = [];
    const ok = { properties: { name: "2 Rue du Collège", postcode: "11700", city: "Capendu" } };
    const chercher = async (u: string) => { urls.push(u); return { features: [ok, ok, { properties: { name: "x", postcode: "abc", city: "Y" } }, { properties: {} }] }; };
    expect(await suggestionsAdresse("2 rue du col", "11700", chercher)).toEqual([
      { libelle: "2 Rue du Collège, 11700 Capendu", adresse: "2 Rue du Collège", code_postal: "11700", ville: "Capendu" },
    ]);
    expect(urls[0]).toContain("postcode=11700");
    expect(await suggestionsAdresse("2 ", null, chercher)).toEqual([]);
    expect(urls).toHaveLength(1);
  });
  it("renvoie une liste vide, sans planter, quand le service est indisponible ou répond autre chose", async () => {
    const panne = async () => { throw new Error("hors service"); };
    expect(await communesDuCodePostal("11700", panne)).toEqual([]);
    expect(await suggestionsAdresse("2 rue du collège", null, panne)).toEqual([]);
    expect(await suggestionsAdresse("2 rue du collège", null, async () => "n'importe quoi")).toEqual([]);
  });
});

describe("annonce d'un document partagé", () => {
  it("nomme le bailleur, le document et le logement, sans lien personnel", () => {
    const m = courrielDocumentPartage({ bailleur: "Alice Martin", logement: "12 rue des Lilas 69003 Lyon", nomDocument: "Bail signé.pdf", categorie: "Bail" });
    expect(m.objet).toBe("Alice Martin a mis un document à votre disposition");
    expect(m.texte).toContain("« Bail signé.pdf » (bail)");
    expect(m.texte).toContain("12 rue des Lilas 69003 Lyon");
    expect(m.texte).not.toContain("http");
  });
  it("nettoie le nom du fichier : aucun saut de ligne ni caractère de contrôle venu de l'extérieur", () => {
    const m = courrielDocumentPartage({ bailleur: "A", logement: "L", nomDocument: "x\r\nBcc: pirate@exemple.test\u0000.pdf", categorie: "Autre" });
    expect(m.texte).toContain("« x Bcc: pirate@exemple.test .pdf »");
    expect(m.texte.split("\n")[2]).toContain("Bcc:");
  });
});

import { composerRecapitulatif, recapitulatifEnPdf } from "../recapitulatif";
describe("récapitulatif annuel", () => {
  const bilan: Bilan = { annee: 2026, depenses_sans_logement: { taxe_fonciere: 30000 }, lots: [
    { lot_id: "a", designation: "T2 rue des Lilas", meuble: false, loyers_cents: 720000, charges_cents: 60000, depenses: { assurance: 15000, teom: 8000 } },
    { lot_id: "b", designation: "Studio meublé", meuble: true, loyers_cents: 400000, charges_cents: 0, depenses: { travaux: 50000 } },
  ] };
  const parametres: ParametreFiscal[] = [
    { code: "micro_foncier_plafond_cents", a_partir_de: 2020, valeur: 1500000, reference: "x" }, { code: "micro_foncier_abattement_pct", a_partir_de: 2020, valeur: 30, reference: "x" },
    { code: "micro_bic_plafond_cents", a_partir_de: 2020, valeur: 7770000, reference: "x" }, { code: "micro_bic_abattement_pct", a_partir_de: 2020, valeur: 50, reference: "x" },
  ];
  const bailleur = { nom: "Alice Martin", adresse: "1 rue du Test 69003 Lyon" };
  it("additionne les loyers, les charges et les dépenses, avec et sans logement", () => {
    const r = composerRecapitulatif(bilan, parametres, bailleur);
    expect(r.loyersCents).toBe(1120000);
    expect(r.chargesCents).toBe(60000);
    expect(r.depensesCents).toBe(15000 + 8000 + 50000 + 30000);
    expect(r.logements[0]).toMatchObject({ recuperablesCents: 8000, proprietaireCents: 15000 });
    expect(r.sansLogement).toHaveLength(1);
  });
  it("sépare la location nue (foncier) de la location meublée", () => {
    const r = composerRecapitulatif(bilan, parametres, bailleur);
    expect(r.foncier?.recettesCents).toBe(720000);
    expect(r.meuble?.recettesCents).toBe(400000);
    expect(composerRecapitulatif({ ...bilan, lots: [bilan.lots[1]] }, parametres, bailleur).foncier).toBeNull();
  });
  it("produit un PDF lisible, sur plusieurs pages quand il y a beaucoup de logements", async () => {
    const un = await recapitulatifEnPdf(composerRecapitulatif(bilan, parametres, bailleur));
    expect(Buffer.from(un.slice(0, 5)).toString()).toBe("%PDF-");
    const beaucoup = { ...bilan, lots: Array.from({ length: 60 }, (_, i) => ({ ...bilan.lots[0], lot_id: String(i), designation: `Logement numéro ${i + 1} avec un nom assez long pour passer à la ligne dans la colonne` })) };
    const long = await recapitulatifEnPdf(composerRecapitulatif(beaucoup, parametres, bailleur));
    expect(long.length).toBeGreaterThan(un.length);
  });
});

describe("invitation d'un collaborateur", () => {
  it("dit qui invite, sur quel compte, avec quel rôle, et que le lien ne vaut que pour cette adresse", () => {
    const m = courrielInvitation({ invitant: "Alice", compte: "SCI des Lilas", role: "Comptable", lien: "https://quittancio.fr/invitation/abc" });
    expect(m.objet).toBe("Alice vous invite à rejoindre « SCI des Lilas » sur Quittancio");
    expect(m.texte).toContain("avec le rôle : comptable");
    expect(m.texte).toContain("https://quittancio.fr/invitation/abc");
    expect(m.texte).toContain("ne fonctionne qu'avec cette adresse e-mail");
  });
  it("nettoie les noms venus de l'extérieur : pas de saut de ligne dans l'objet", () => {
    const m = courrielInvitation({ invitant: "Alice\r\nBcc: pirate@exemple.test", compte: "X\u0000Y", role: "Lecture seule", lien: "https://q/i/abc" });
    expect(m.objet).not.toMatch(/[\r\n\u0000]/);
    expect(m.objet).toContain("Alice Bcc: pirate@exemple.test");
  });
});

import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { couleurDe, logoDe, tailleLogo } from "../logo-pdf";
import { documentEnPdf } from "../quittance-pdf";
describe("logo sur les PDF", () => {
  const png = async () => (await sharp({ create: { width: 300, height: 100, channels: 3, background: "#0f5c4a" } }).png().toBuffer()).toString("base64");
  const jpeg = async () => (await sharp({ create: { width: 300, height: 100, channels: 3, background: "#0f5c4a" } }).jpeg().toBuffer()).toString("base64");
  const webp = async () => (await sharp({ create: { width: 300, height: 100, channels: 3, background: "#0f5c4a" } }).webp().toBuffer()).toString("base64");
  it("lit la couleur, qu'elle vienne seule ou avec la marque", () => {
    expect(couleurDe("#0f5c4a")).toBe("#0f5c4a");
    expect(couleurDe({ couleur: "#7a3b8f" })).toBe("#7a3b8f");
    expect(couleurDe(null)).toBeNull();
  });
  it("prépare un PNG, un JPEG et un WebP (converti), et rien quand il n'y a pas de logo ou qu'il est illisible", async () => {
    for (const [type, base64] of [["image/png", await png()], ["image/jpeg", await jpeg()], ["image/webp", await webp()]] as const) {
      const pdf = await PDFDocument.create();
      const image = await logoDe(pdf, { couleur: null, logo_type: type, logo_base64: base64 });
      expect(image, type).not.toBeNull();
      expect(image!.width).toBe(300);
    }
    const pdf = await PDFDocument.create();
    expect(await logoDe(pdf, { logo_type: null, logo_base64: null })).toBeNull();
    expect(await logoDe(pdf, "#0f5c4a")).toBeNull();
    expect(await logoDe(pdf, { logo_type: "image/png", logo_base64: "pas une image" })).toBeNull();
  });
  it("réduit un grand logo sans le déformer ni l'agrandir", async () => {
    const pdf = await PDFDocument.create();
    const image = (await logoDe(pdf, { logo_type: "image/png", logo_base64: await png() }))!;
    expect(tailleLogo(image, 150, 30)).toEqual({ largeur: 90, hauteur: 30 });
    expect(tailleLogo(image, 1000, 1000)).toEqual({ largeur: 300, hauteur: 100 });
  });
  it("un document sort avec le logo, et sort aussi quand le logo est illisible", async () => {
    const doc = { titre: "Quittance", paragraphes: ["Texte."], lignes: [["Total reçu", "650,00 €"]] as [string, string][], mention: "Fait à Lyon." };
    const bailleur = { nom: "Alice", adresse: "1 rue du Test 69003 Lyon" };
    const sans = await documentEnPdf(doc, bailleur, "Hugo Marty", "2 rue du Collège 11700 Capendu", "#0f5c4a");
    const avec = await documentEnPdf(doc, bailleur, "Hugo Marty", "2 rue du Collège 11700 Capendu", { couleur: "#0f5c4a", logo_type: "image/png", logo_base64: await png() });
    const casse = await documentEnPdf(doc, bailleur, "Hugo Marty", "2 rue du Collège 11700 Capendu", { couleur: "#0f5c4a", logo_type: "image/png", logo_base64: "xxxx" });
    expect(avec.length).toBeGreaterThan(sans.length);
    expect(Buffer.from(casse.slice(0, 5)).toString()).toBe("%PDF-");
  });
});

import { photoEnPdf } from "../photo-pdf";
describe("photos dans les documents", () => {
  const photo = async (l: number, h: number, format: "jpeg" | "png" | "webp" = "jpeg") => {
    // Une image bruitée, donc lourde : une vraie photo ne se compresse pas comme un aplat.
    const brut = Buffer.alloc(l * h * 3); for (let i = 0; i < brut.length; i++) brut[i] = (i * 7919 + (i >> 5) * 31) & 255;
    return new Uint8Array(await sharp(brut, { raw: { width: l, height: h, channels: 3 } })[format]().toBuffer());
  };
  it("transforme une grande photo en PDF léger d'une page, sans extension d'image dans le nom", async () => {
    const entree = await photo(3000, 2000);
    const r = await photoEnPdf(entree, "image/jpeg", "IMG_1234.jpeg");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Buffer.from(r.octets.slice(0, 5)).toString()).toBe("%PDF-");
    expect(r.nom).toBe("IMG_1234");
    expect(r.octets.length).toBeLessThan(2 * 1024 * 1024);
    expect((await PDFDocument.load(r.octets)).getPageCount()).toBe(1);
  });
  it("oriente la page comme la photo", async () => {
    const paysage = await photoEnPdf(await photo(800, 400), "image/jpeg", "a.jpg");
    const portrait = await photoEnPdf(await photo(400, 800), "image/jpeg", "b.jpg");
    if (!paysage.ok || !portrait.ok) throw new Error("conversion");
    expect((await PDFDocument.load(paysage.octets)).getPage(0).getWidth()).toBeGreaterThan(700);
    expect((await PDFDocument.load(portrait.octets)).getPage(0).getWidth()).toBeLessThan(700);
  });
  it("accepte PNG et WebP, refuse le reste et ce qui n'est pas une image", async () => {
    expect((await photoEnPdf(await photo(300, 200, "png"), "image/png", "a.png")).ok).toBe(true);
    expect((await photoEnPdf(await photo(300, 200, "webp"), "image/webp", "a.webp")).ok).toBe(true);
    expect((await photoEnPdf(new Uint8Array([1, 2, 3]), "image/gif", "a.gif")).ok).toBe(false);
    expect((await photoEnPdf(new Uint8Array([1, 2, 3]), "image/jpeg", "a.jpg")).ok).toBe(false);
    expect((await photoEnPdf(new Uint8Array(0), "image/jpeg", "a.jpg")).ok).toBe(false);
  });
});

import { lienTelephone, libelleContact, libelleNature, libelleStatut } from "../travaux";
describe("carnet d'adresses et travaux", () => {
  it("fabrique un lien d'appel propre, sans espace ni caractère étranger", () => {
    expect(lienTelephone("04 72 00 00 00")).toBe("tel:0472000000");
    expect(lienTelephone("+33 (0)4.72.00.00.00")).toBe("tel:+330472000000");
    expect(lienTelephone("06 12 34 56 78 ; rm")).toBe("tel:0612345678");
  });
  it("donne des libellés en français, et rend le code lui-même s'il est inconnu", () => {
    expect(libelleContact("prestataire")).toBe("Prestataire");
    expect(libelleNature("sinistre")).toBe("Sinistre");
    expect(libelleStatut("termine")).toBe("Terminée");
    expect(libelleStatut("inconnu")).toBe("inconnu");
  });
});

describe("lettre de révision : IRL ou ILC", () => {
  const base = { bailleur: "Alice", locataire: "Café du Port", logement: "5 quai Neuf 34500 Béziers", trimestre: 2, anneeAncienne: 2001, anneeNouvelle: 2002,
    indiceAncien: 100, indiceNouveau: 103, ancienLoyerCents: 100000, nouveauLoyerCents: 103000, chargesCents: 0, demandeeLe: "2026-11-29", faitLe: "2026-11-29" };
  it("cite l'ILC et parle d'un local pour un bail commercial", () => {
    const l = composerLettreRevision({ ...base, indiceCode: "ILC" });
    expect(l.paragraphes[1]).toContain("Le bail du local situé");
    expect(l.paragraphes[1]).toContain("indice des loyers commerciaux (ILC)");
    expect(l.paragraphes[3]).toContain("1 000,00 € × 103,00 ÷ 100,00 = 1 030,00 €");
  });
  it("reste identique à avant pour un logement : IRL et « logement »", () => {
    for (const d of [base, { ...base, indiceCode: "IRL" as const }]) {
      const l = composerLettreRevision(d);
      expect(l.paragraphes[1]).toContain("Le bail du logement situé");
      expect(l.paragraphes[1]).toContain("indice de référence des loyers (IRL)");
    }
  });
});

import { calculerRentabilite, pourcentLisible } from "../rentabilite";
describe("rentabilité d'un logement", () => {
  it("calcule la rentabilité brute et nette en dixièmes de pour cent", () => {
    // 7 200 € de loyers sur 160 000 € : 4,5 % brut ; 1 350 € de charges : 3,66 % net, arrondi à 3,7.
    expect(calculerRentabilite({ prixAchatCents: 16000000, loyersCents: 720000, depensesProprietaireCents: 135000 })).toEqual({ bruteDixiemes: 45, netteDixiemes: 37 });
  });
  it("ne devine rien sans prix d'achat, et rend une rentabilité nette négative quand les dépenses dépassent les loyers", () => {
    expect(calculerRentabilite({ prixAchatCents: null, loyersCents: 100, depensesProprietaireCents: 0 })).toBeNull();
    expect(calculerRentabilite({ prixAchatCents: 0, loyersCents: 100, depensesProprietaireCents: 0 })).toBeNull();
    expect(calculerRentabilite({ prixAchatCents: 10000000, loyersCents: 200000, depensesProprietaireCents: 500000 })?.netteDixiemes).toBe(-30);
  });
  it("se lit à la française", () => {
    expect(pourcentLisible(45)).toBe("4,5 %");
    expect(pourcentLisible(-30)).toBe("−3,0 %");
    expect(pourcentLisible(0)).toBe("0,0 %");
  });
});

import { classerRappels, delaiLisible, joursAvant } from "../rappels";
describe("tâches et échéances", () => {
  const r = (id: string, echeance: string, fait_le: string | null = null) => ({ id, lot_id: null, titre: id, notes: null, echeance, repetition: "aucune", fait_le });
  it("compte les jours entre deux dates calendaires, sans dérive d'heure d'été", () => {
    expect(joursAvant("2026-11-30", "2026-11-29")).toBe(1);
    expect(joursAvant("2026-03-29", "2026-03-27")).toBe(2); // changement d'heure
    expect(joursAvant("2026-11-25", "2026-11-29")).toBe(-4);
    expect(joursAvant("2026-11-29", "2026-11-29")).toBe(0);
  });
  it("range les tâches : en retard, dans les sept jours, plus tard, faites", () => {
    const c = classerRappels([r("a", "2026-11-20"), r("b", "2026-11-29"), r("c", "2026-12-06"), r("d", "2026-12-07"), r("e", "2026-11-01", "2026-11-02")], "2026-11-29");
    expect(c.enRetard.map((x) => x.id)).toEqual(["a"]);
    expect(c.bientot.map((x) => x.id)).toEqual(["b", "c"]);
    expect(c.plusTard.map((x) => x.id)).toEqual(["d"]);
    expect(c.faits.map((x) => x.id)).toEqual(["e"]);
  });
  it("dit le délai en clair", () => {
    expect(delaiLisible(-1)).toBe("en retard de 1 jour");
    expect(delaiLisible(-3)).toBe("en retard de 3 jours");
    expect(delaiLisible(0)).toBe("aujourd'hui");
    expect(delaiLisible(1)).toBe("demain");
    expect(delaiLisible(5)).toBe("dans 5 jours");
  });
});

import { courrielEspaceProprietaire } from "../courriel";
describe("espace du propriétaire", () => {
  it("l'e-mail nomme l'agence, donne le lien, et rappelle qu'il est personnel", () => {
    const m = courrielEspaceProprietaire({ agence: "Agence du Port", lien: "https://quittancio.fr/proprietaire/abc" });
    expect(m.objet).toBe("Agence du Port vous ouvre votre espace propriétaire");
    expect(m.texte).toContain("https://quittancio.fr/proprietaire/abc");
    expect(m.texte).toContain("ne le transmettez pas");
  });
});

import { syntheseImmeuble } from "../immeubles";
describe("synthèse d'un immeuble", () => {
  const lots = [
    { id: "a", designation: "T2 étage 1", immeuble_id: "I1" }, { id: "b", designation: "T3 étage 2", immeuble_id: "I1" },
    { id: "c", designation: "Studio", immeuble_id: "I1" }, { id: "d", designation: "Maison", immeuble_id: "I2" }, { id: "e", designation: "Isolé", immeuble_id: null },
  ];
  const baux = [{ lot_id: "a", loyer_cents: 60000, charges_cents: 5000 }, { lot_id: "b", loyer_cents: 85000, charges_cents: 7000 }, { lot_id: "d", loyer_cents: 99000, charges_cents: 0 }];
  it("compte les logements, les loués, les vacants et les loyers du seul immeuble demandé", () => {
    expect(syntheseImmeuble(lots, baux, "I1")).toEqual({ logements: 3, loues: 2, vacants: 1, loyersCents: 145000, chargesCents: 12000, occupationPct: 67 });
    expect(syntheseImmeuble(lots, baux, "I2")).toMatchObject({ logements: 1, loues: 1, vacants: 0, loyersCents: 99000, occupationPct: 100 });
  });
  it("rend une occupation nulle (et non 0 %) pour un immeuble sans logement", () => {
    expect(syntheseImmeuble(lots, baux, "I3")).toEqual({ logements: 0, loues: 0, vacants: 0, loyersCents: 0, chargesCents: 0, occupationPct: null });
  });
  it("ne compte un logement loué qu'une fois, même avec deux baux actifs par erreur", () => {
    const s = syntheseImmeuble(lots, [...baux, { lot_id: "a", loyer_cents: 70000, charges_cents: 0 }], "I1");
    expect(s.loues).toBe(2); expect(s.loyersCents).toBe(155000);
  });
});

import { libelleStatutCandidat, nomCandidat, parStatut } from "../candidats";
describe("candidats locataires", () => {
  const c = (id: string, statut: string, cree: string, prenom = "") => ({ id, lot_id: "L", prenom, nom: id, email: null, telephone: null, statut, date_visite: null, revenus_mensuels_cents: null, notes: null, created_at: cree });
  it("range les candidats par statut dans l'ordre du dossier, les plus récents d'abord, sans statut vide", () => {
    const g = parStatut([c("a", "retenu", "2026-11-01"), c("b", "nouveau", "2026-11-02"), c("c", "nouveau", "2026-11-05"), c("d", "refuse", "2026-10-01")]);
    expect(g.map((x) => x.code)).toEqual(["nouveau", "retenu", "refuse"]);
    expect(g[0].candidats.map((x) => x.id)).toEqual(["c", "b"]);
  });
  it("compose le nom et rend le code d'un statut inconnu", () => {
    expect(nomCandidat({ prenom: "Hugo", nom: "Marty" })).toBe("Hugo Marty");
    expect(nomCandidat({ prenom: "", nom: "Marty" })).toBe("Marty");
    expect(libelleStatutCandidat("visite")).toBe("Visite prévue");
    expect(libelleStatutCandidat("zzz")).toBe("zzz");
  });
});

import { courrielMessageLocataire } from "../courriel";
describe("message du bailleur à son locataire", () => {
  it("garde le texte du bailleur et ajoute le pied qui dit de qui il vient", () => {
    const m = courrielMessageLocataire({ bailleur: "Alice Martin", objet: "Passage du plombier", corps: "Bonjour,\nle plombier passe mardi." });
    expect(m.objet).toBe("Passage du plombier");
    expect(m.texte).toContain("le plombier passe mardi.");
    expect(m.texte).toContain("Message envoyé par Alice Martin");
    expect(m.texte).toContain("répondez à ce message");
  });
  it("nettoie l'objet (aucun saut de ligne : pas d'en-tête injecté) et le corps (caractères de contrôle, lignes vides en excès)", () => {
    const m = courrielMessageLocataire({ bailleur: "A", objet: "Objet\r\nBcc: pirate@exemple.test", corps: "Haut\u0000\r\n\r\n\r\n\r\nBas" });
    expect(m.objet).toBe("Objet Bcc: pirate@exemple.test");
    expect(m.objet).not.toMatch(/[\r\n]/);
    expect(m.texte.startsWith("Haut\n\nBas")).toBe(true);
  });
});

import { bpVersPourcent, partsDuBail, partsEgales, pourcentVersBp, repartirMontant } from "../colocation";
describe("colocation : répartition du loyer", () => {
  it("partage au centime près : la somme est toujours le montant de départ", () => {
    // 1 000,01 € en trois parts (33,34 %, 33,33 %, 33,33 %) : 333,40 + 333,30 + 333,30 = 1 000,00 ; le centime restant va à la plus forte part.
    const r = repartirMontant(100001, [{ id: "a", bp: 3334 }, { id: "b", bp: 3333 }, { id: "c", bp: 3333 }]);
    expect([r.get("a"), r.get("b"), r.get("c")]).toEqual([33341, 33330, 33330]);
    expect([...r.values()].reduce((s, v) => s + v, 0)).toBe(100001);
    // Un loyer qui se divise exactement n'a aucun reste à distribuer.
    expect([...repartirMontant(90000, [{ id: "a", bp: 5000 }, { id: "b", bp: 3000 }, { id: "c", bp: 2000 }]).values()]).toEqual([45000, 27000, 18000]);
  });
  it("garde la somme exacte sur de nombreux montants et répartitions", () => {
    for (let total = 0; total < 3000; total += 37) {
      for (const n of [2, 3, 4, 5, 6]) {
        const parts = partsEgales(n).map((bp, i) => ({ id: String(i), bp }));
        const somme = [...repartirMontant(total, parts).values()].reduce((s, v) => s + v, 0);
        expect(somme).toBe(total);
      }
    }
    const inegales = [{ id: "a", bp: 5000 }, { id: "b", bp: 3333 }, { id: "c", bp: 1667 }];
    for (let total = 0; total < 5000; total += 13) expect([...repartirMontant(total, inegales).values()].reduce((s, v) => s + v, 0)).toBe(total);
  });
  it("refuse une répartition qui ne fait pas 100 %", () => {
    expect(() => repartirMontant(1000, [{ id: "a", bp: 5000 }, { id: "b", bp: 4000 }])).toThrow();
    expect(() => repartirMontant(1000, [])).toThrow();
    expect(() => repartirMontant(-1, [{ id: "a", bp: 10000 }])).toThrow();
  });
  it("répartit également : toujours 10 000, les premiers prennent le reste", () => {
    expect(partsEgales(2)).toEqual([5000, 5000]);
    expect(partsEgales(3)).toEqual([3334, 3333, 3333]);
    for (let n = 1; n <= 6; n++) expect(partsEgales(n).reduce((s, v) => s + v, 0)).toBe(10000);
  });
  it("lit un pourcentage saisi à la française et le rend lisible", () => {
    expect(pourcentVersBp("40")).toBe(4000);
    expect(pourcentVersBp("33,33 %")).toBe(3333);
    expect(pourcentVersBp("100")).toBe(10000);
    expect(pourcentVersBp("0")).toBeNull();
    expect(pourcentVersBp("100,01")).toBeNull();
    expect(pourcentVersBp("12,345")).toBeNull();
    expect(pourcentVersBp("abc")).toBeNull();
    expect(bpVersPourcent(4000)).toBe("40 %");
    expect(bpVersPourcent(3333)).toBe("33,33 %");
    expect(bpVersPourcent(3350)).toBe("33,5 %");
  });
  it("ne reconnaît des parts que si elles sont complètes et font 100 %", () => {
    expect(partsDuBail([{ id: "a", quote_part_bp: 6000 }, { id: "b", quote_part_bp: 4000 }])).toEqual([{ id: "a", bp: 6000 }, { id: "b", bp: 4000 }]);
    expect(partsDuBail([{ id: "a", quote_part_bp: 6000 }, { id: "b", quote_part_bp: null }])).toBeNull();
    expect(partsDuBail([{ id: "a", quote_part_bp: 6000 }, { id: "b", quote_part_bp: 3000 }])).toBeNull();
    expect(partsDuBail([{ id: "a", quote_part_bp: 10000 }])).toBeNull();
  });
});

describe("colocation : montants par locataire", () => {
  it("rend exactement le loyer et les charges, séparément", async () => {
    const { montantsParLocataire } = await import("../colocation");
    const m = montantsParLocataire(100001, 5000, [{ id: "a", quote_part_bp: 3334 }, { id: "b", quote_part_bp: 3333 }, { id: "c", quote_part_bp: 3333 }])!;
    const v = [...m.values()];
    expect(v.reduce((s, x) => s + x.loyerCents, 0)).toBe(100001);
    expect(v.reduce((s, x) => s + x.chargesCents, 0)).toBe(5000);
  });
  it("rend null si la colocation est solidaire", async () => {
    const { montantsParLocataire } = await import("../colocation");
    expect(montantsParLocataire(80000, 0, [{ id: "a" }, { id: "b" }])).toBeNull();
    expect(montantsParLocataire(80000, 0, [{ id: "a", quote_part_bp: 10000 }])).toBeNull();
  });
});

describe("appel de loyer avec l'aide au logement", () => {
  const base = { bailleur: { nom: "Jérôme Bouba", adresse: "1 rue X, 34500 Béziers" }, periodeDebut: "2026-12-01", periodeFin: "2026-12-31", dateEcheance: "2026-12-01",
    loyerCents: 65000, chargesCents: 5000, arrieresCents: 0, paiement: null, reference: "Loyer décembre", faitLe: "2026-11-25" };
  it("retire l'aide prévisionnelle du montant à payer", async () => {
    const { composerAppelLoyer } = await import("../appel-loyer");
    const a = composerAppelLoyer({ ...base, aide: { organisme: "caf", cents: 25000 } });
    expect(a.aPayerCents).toBe(45000);
    expect(a.lignes.at(-1)).toEqual(["Montant prévisionnel à payer par vous", expect.stringContaining("450,00")]);
    expect(a.paragraphes.join(" ")).toContain("régularisé le mois suivant");
  });
  it("ne laisse pas l'aide dépasser le loyer appelé, et ajoute les arriérés", async () => {
    const { composerAppelLoyer } = await import("../appel-loyer");
    expect(composerAppelLoyer({ ...base, aide: { organisme: "msa", cents: 90000 } }).aPayerCents).toBe(0);
    expect(composerAppelLoyer({ ...base, aide: null, arrieresCents: 10000 }).aPayerCents).toBe(80000);
  });
  it("sans aide, le document ne parle pas d'aide", async () => {
    const { composerAppelLoyer } = await import("../appel-loyer");
    const a = composerAppelLoyer({ ...base, aide: null });
    expect(a.aPayerCents).toBe(70000);
    expect(JSON.stringify(a)).not.toContain("Aide au logement");
  });
});

describe("tarif par paliers de logements", () => {
  const paliers = [{ lots_max: 3, prix_mensuel_cents: 690 }, { lots_max: 5, prix_mensuel_cents: 990 }, { lots_max: 10, prix_mensuel_cents: 1590 }, { lots_max: null, prix_mensuel_cents: 8700 }];
  it("est gratuit jusqu'à la limite de l'offre gratuite", async () => {
    const { prixPourLogements } = await import("../tarifs");
    expect(prixPourLogements(paliers, 1, 2)).toBe(0);
    expect(prixPourLogements(paliers, 2, 2)).toBe(0);
  });
  it("prend le premier palier qui couvre le nombre de logements", async () => {
    const { prixPourLogements } = await import("../tarifs");
    expect(prixPourLogements(paliers, 3, 2)).toBe(690);
    expect(prixPourLogements(paliers, 4, 2)).toBe(990);
    expect(prixPourLogements(paliers, 10, 2)).toBe(1590);
  });
  it("au-delà du dernier palier, c'est le prix illimité", async () => {
    const { prixPourLogements, prixIllimite } = await import("../tarifs");
    expect(prixPourLogements(paliers, 11, 2)).toBe(8700);
    expect(prixPourLogements(paliers, 500, 2)).toBe(8700);
    expect(prixIllimite(paliers)).toBe(8700);
  });
  it("sans tarif défini, rien n'est affiché", async () => {
    const { prixPourLogements } = await import("../tarifs");
    expect(prixPourLogements([], 5, 2)).toBeNull();
  });
});
