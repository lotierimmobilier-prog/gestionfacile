// Lot B : regroupement des retards et des tâches du tableau de bord, tri et filtre de la page « Retards », statut « en cours » d'une location.
import { describe, expect, it } from "vitest";
import { SEUIL_REGROUPEMENT, listeAFaire, type EtatCompte } from "../a-faire";
import { estEnCours, filtreSortieNonPassee, repartirEnCours } from "../bail-en-cours";
import { filtrerRetards, joursDeRetard, regrouperRetards, totalRetards, trierRetards, type Retard } from "../retards";

const base: EtatCompte = { lotsReels: 30, lotsExemple: 0, quota: { utilises: 30, maximum: null }, joursEssai: null, peutGerer: true };
const codes = (e: Partial<EtatCompte>) => listeAFaire({ ...base, ...e }).map((t) => t.code);
const n = (k: number) => Array.from({ length: k }, (_, i) => i + 1);

const retard = (id: string, resteCents: number, depuis: string, proprio?: string, echeances = 1): Retard => ({
  bailId: id, locataire: `Locataire ${id}`, logement: `Logement ${id}`, resteCents, echeances, depuis,
  proprietaire: proprio ? { id: `p-${proprio}`, nom: proprio } : null,
});

describe("tableau de bord : les tâches d'action passent avant tout le reste", () => {
  it("ordre : rapprochement, préavis, dépôts à restituer, révisions, assurances, puis la carte de retards, puis le reste", () => {
    const attendu = ["releve_a_rapprocher", "preavis_b1", "depart_b2", "revisions", "assurance_b3", "retards", "demandes_locataires", "adresse_bailleur"];
    const etat: Partial<EtatCompte> = {
      // Désordre volontaire : l'ordre de sortie ne dépend pas de l'ordre de saisie.
      bailleurAConfigurer: true, demandesLocataires: 2,
      retards: [{ bailId: "r1", locataire: "A", logement: "L", resteCents: 1000, echeances: 1 }, { bailId: "r2", locataire: "B", logement: "M", resteCents: 500, echeances: 1 }],
      assurances: [{ bailId: "b3", locataire: "C", titre: "Attestation", expiree: true }],
      revisions: 2,
      departs: [{ bailId: "b2", locataire: "D", dateLimite: "2027-01-31", enRetard: false }],
      preavis: [{ bailId: "b1", locataire: "E", fin: "2026-12-31", jours: 31, titre: "Préavis de E" }],
      releves: 4,
    };
    expect(codes(etat)).toEqual(attendu);
  });
  it("l'essai qui se termine reste en tête (il bloque l'écriture de tout le compte)", () => {
    expect(codes({ joursEssai: -1, releves: 1 })).toEqual(["essai_termine", "releve_a_rapprocher"]);
  });
});

describe("tableau de bord : les loyers en retard tiennent en UNE carte", () => {
  const trente = n(30).map((i) => ({ bailId: `b${i}`, locataire: `L${i}`, logement: `Lot ${i}`, resteCents: 60000, echeances: 1, depuis: "2026-10-05" }));
  it("30 locataires en retard : une seule carte, pluriel, total en euros, lien vers /retards", () => {
    const t = listeAFaire({ ...base, retards: trente });
    expect(t.filter((x) => x.code.startsWith("retard"))).toHaveLength(1);
    expect(t[0]).toMatchObject({ code: "retards", ton: "bloquant", titre: "30 locataires en retard, 18 000,00 € à recevoir", href: "/retards", action: "Voir la liste des retards" });
    expect(t[0].detail).toBe("30 loyers impayés, le plus ancien dû depuis le 5 octobre 2026.");
  });
  it("2 locataires : « 2 locataires » ; 1 seul : singulier, et le lien mène à la location", () => {
    expect(listeAFaire({ ...base, retards: trente.slice(0, 2) })[0].titre).toBe("2 locataires en retard, 1 200,00 € à recevoir");
    const un = listeAFaire({ ...base, retards: [{ ...trente[0], echeances: 3 }] })[0];
    expect(un).toMatchObject({ titre: "1 locataire en retard, 600,00 € à recevoir", href: "/locations/b1", detail: "L1 : 3 loyers impayés pour Lot 1." });
  });
  it("aucun retard : aucune carte", () => {
    expect(codes({ retards: [] })).not.toContain("retards");
  });
});

describe(`regroupement au-delà de ${SEUIL_REGROUPEMENT} éléments d'un même type, détail en dessous`, () => {
  const preavis = (k: number) => n(k).map((i) => ({ bailId: `b${i}`, locataire: `L${i}`, fin: `2026-12-${String(i).padStart(2, "0")}`, jours: i === 1 ? 3 : 10 + i, titre: `Préavis de L${i}` }));
  const departs = (k: number, enRetard = false) => n(k).map((i) => ({ bailId: `b${i}`, locataire: `L${i}`, dateLimite: `2027-01-${String(i).padStart(2, "0")}`, enRetard }));
  const assurances = (k: number, expiree = false) => n(k).map((i) => ({ bailId: `b${i}`, locataire: `L${i}`, titre: `Attestation de L${i}`, expiree }));

  it("exactement 5 : le détail est gardé, 6 : une seule carte", () => {
    expect(codes({ preavis: preavis(5) }).filter((c) => c.startsWith("preavis"))).toHaveLength(5);
    expect(codes({ preavis: preavis(6) }).filter((c) => c.startsWith("preavis"))).toEqual(["preavis"]);
    expect(codes({ departs: departs(5) }).filter((c) => c.startsWith("depart"))).toHaveLength(5);
    expect(codes({ departs: departs(6) }).filter((c) => c.startsWith("depart"))).toEqual(["departs"]);
    expect(codes({ assurances: assurances(5) }).filter((c) => c.startsWith("assurance"))).toHaveLength(5);
    expect(codes({ assurances: assurances(6) }).filter((c) => c.startsWith("assurance"))).toEqual(["assurances"]);
  });
  it("révisions : « 8 révisions à faire » au-delà de 5, « 3 loyers à réviser » en dessous", () => {
    const t8 = listeAFaire({ ...base, revisions: 8 })[0];
    expect(t8).toMatchObject({ code: "revisions", titre: "8 révisions à faire", href: "/revisions" });
    expect(listeAFaire({ ...base, revisions: 5 })[0].titre).toBe("5 loyers à réviser");
    expect(listeAFaire({ ...base, revisions: 1 })[0].titre).toBe("Un loyer à réviser");
  });
  it("la carte groupée des dépôts garde l'urgence et mène à /departs", () => {
    const t = listeAFaire({ ...base, departs: departs(8, true) })[0];
    expect(t).toMatchObject({ code: "departs", ton: "bloquant", etiquette: "En retard", titre: "8 dépôts de garantie à restituer", href: "/departs" });
    expect(t.detail).toBe("8 délais sont dépassés : une majoration s'ajoute chaque mois.");
    const dans = listeAFaire({ ...base, departs: departs(7) })[0];
    expect(dans).toMatchObject({ ton: "alerte", detail: "Le plus proche est à rendre au plus tard le 1er janvier 2027." });
  });
  it("la carte groupée des préavis nomme le plus proche, et des assurances garde le ton alerte si l'une est à demander", () => {
    const p = listeAFaire({ ...base, preavis: preavis(9) })[0];
    expect(p).toMatchObject({ code: "preavis", titre: "9 préavis en cours, états des lieux de sortie à fixer", ton: "alerte", href: "/locations" });
    expect(p.detail).toBe("Le plus proche se termine le 1er décembre 2026 (L1).");
    expect(listeAFaire({ ...base, assurances: assurances(7, true) })[0]).toMatchObject({ ton: "alerte", titre: "7 attestations d'assurance à demander ou à renouveler", href: "/assurances" });
    expect(listeAFaire({ ...base, assurances: assurances(7, false) })[0].ton).toBe("info");
  });
  it("rappels : au-delà de 5, une carte vers /taches", () => {
    const r = (k: number) => n(k).map((i) => ({ id: `r${i}`, titre: `Tâche ${i}`, jours: i === 1 ? -2 : 3 }));
    expect(codes({ rappels: r(5) }).filter((c) => c.startsWith("rappel"))).toHaveLength(5);
    expect(listeAFaire({ ...base, rappels: r(6) })[0]).toMatchObject({ code: "rappels", ton: "bloquant", titre: "6 tâches à faire ou à venir", detail: "1 tâche est en retard.", href: "/taches" });
  });
  it("un lecteur ne voit toujours aucune tâche, même groupée", () => {
    expect(listeAFaire({ ...base, peutGerer: false, revisions: 9, preavis: preavis(9) })).toEqual([]);
  });
});

describe("page « Retards » : regroupement, tri et filtre", () => {
  const liste = [
    retard("a", 120000, "2026-09-05", "Martin"),
    retard("b", 45000, "2026-11-05", "Bernard"),
    retard("c", 90000, "2026-10-05", "Martin"),
    retard("d", 45000, "2026-08-05"),
  ];
  const ids = (l: Retard[]) => l.map((r) => r.bailId);

  it("regroupe les échéances impayées par location, avec la plus ancienne date et le total", () => {
    const r = regrouperRetards(
      [{ id: "x", locataire: "X", logement: "Studio" }, { id: "y", locataire: "Y", logement: "T2" }, { id: "z", locataire: "Z", logement: "T3" }],
      [{ bail_id: "x", reste_cents: 30000, date_echeance: "2026-11-05" }, { bail_id: "x", reste_cents: 30000, date_echeance: "2026-10-05" }, { bail_id: "y", reste_cents: 5000, date_echeance: "2026-11-05" }],
    );
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ bailId: "x", resteCents: 60000, echeances: 2, depuis: "2026-10-05" });
    expect(totalRetards(r)).toEqual({ locataires: 2, resteCents: 65000, echeances: 3 });
  });
  it("tri par montant : le plus gros d'abord ; à égalité, par nom ; sens inversable", () => {
    expect(ids(trierRetards(liste, "montant"))).toEqual(["a", "c", "b", "d"]);
    expect(ids(trierRetards(liste, "montant", "asc"))).toEqual(["b", "d", "c", "a"]);
  });
  it("tri par ancienneté : le retard le plus ancien d'abord (par défaut), ou l'inverse", () => {
    expect(ids(trierRetards(liste, "anciennete"))).toEqual(["d", "a", "c", "b"]);
    expect(ids(trierRetards(liste, "anciennete", "asc"))).toEqual(["b", "c", "a", "d"]);
  });
  it("tri par propriétaire : alphabétique, les logements sans propriétaire en dernier, quel que soit le sens", () => {
    expect(ids(trierRetards(liste, "proprietaire"))).toEqual(["b", "a", "c", "d"]);
    expect(ids(trierRetards(liste, "proprietaire", "desc"))).toEqual(["a", "c", "b", "d"]);
  });
  it("le tri ne modifie pas la liste d'origine", () => {
    const copie = [...liste];
    trierRetards(liste, "anciennete");
    expect(liste).toEqual(copie);
  });
  it("filtre par propriétaire, par texte (sans accent ni casse) et par montant minimum", () => {
    expect(ids(filtrerRetards(liste, { proprietaire: "p-Martin" }))).toEqual(["a", "c"]);
    expect(ids(filtrerRetards(liste, { proprietaire: "aucun" }))).toEqual(["d"]);
    expect(ids(filtrerRetards(liste, { texte: "LOGEMENT b" }))).toEqual(["b"]);
    expect(ids(filtrerRetards([retard("e", 100, "2026-10-01")].map((r) => ({ ...r, locataire: "Hélène Évrard" })), { texte: "helene evrard" }))).toEqual(["e"]);
    expect(ids(filtrerRetards(liste, { minCents: 90000 }))).toEqual(["a", "c"]);
    expect(ids(filtrerRetards(liste, { texte: "martin", minCents: 100000 }))).toEqual(["a"]);
    expect(filtrerRetards(liste, {})).toHaveLength(4);
  });
  it("jours de retard : depuis l'échéance la plus ancienne, jamais négatif", () => {
    expect(joursDeRetard({ depuis: "2026-11-20" }, "2026-11-30")).toBe(10);
    expect(joursDeRetard({ depuis: "2026-12-05" }, "2026-11-30")).toBe(0);
  });
});

describe("une location est « en cours » seulement si son bail est actif et sa sortie pas passée", () => {
  const AJD = "2026-11-30";
  it("actif sans date de sortie, ou sortie future, ou sortie aujourd'hui : en cours", () => {
    expect(estEnCours({ statut: "actif", date_fin: null }, AJD)).toBe(true);
    expect(estEnCours({ statut: "actif", date_fin: "2026-12-31" }, AJD)).toBe(true);
    expect(estEnCours({ statut: "actif", date_fin: AJD }, AJD)).toBe(true);
  });
  it("terminé, ou actif dont la sortie est passée : pas en cours", () => {
    expect(estEnCours({ statut: "termine", date_fin: "2026-10-31" }, AJD)).toBe(false);
    expect(estEnCours({ statut: "termine", date_fin: null }, AJD)).toBe(false);
    expect(estEnCours({ statut: "actif", date_fin: "2026-11-29" }, AJD)).toBe(false);
  });
  it("la liste des locations sépare les baux terminés du bloc « en cours »", () => {
    const baux = [{ id: 1, statut: "actif", date_fin: null }, { id: 2, statut: "termine", date_fin: "2026-09-30" }, { id: 3, statut: "actif", date_fin: "2027-03-01" }, { id: 4, statut: "actif", date_fin: "2026-01-31" }];
    const { enCours, terminees } = repartirEnCours(baux, AJD);
    expect(enCours.map((b) => b.id)).toEqual([1, 3]);
    expect(terminees.map((b) => b.id)).toEqual([2, 4]);
  });
  it("le filtre PostgREST reprend la même règle (sortie vide ou pas passée)", () => {
    expect(filtreSortieNonPassee(AJD)).toBe("date_fin.is.null,date_fin.gte.2026-11-30");
  });
});
