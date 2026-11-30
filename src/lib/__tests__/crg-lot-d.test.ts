import { describe, expect, it, vi } from "vitest";
import { composerCrg, exempleBase, honorairesDe, ligneEncaissement, libelleReglement, lignesCrg, paragrapheDepots, type Imputation } from "../crg";
import { envoyerParLot, moisPrecedent, periodesSeChevauchent, recapitulatifLot, type CrgAEnvoyer, type ResultatGeneration } from "../crg-lot";
import { courrielCrg } from "../courriel";

vi.mock("server-only", () => ({}));

// Lot D : base des honoraires, période réglée par encaissement, dépôt de garantie, génération et envoi en lot.
// Les calculs de référence sont ceux de la base (supabase/tests/99_crg_base_depot.sql, 99_crg_lot_envois.sql) : mêmes chiffres.

describe("honoraires : loyer hors charges ou charges comprises", () => {
  const d = { encaisseCents: 86000, loyerCents: 80000, tauxHonoraires: 7, tauxTva: 20 };
  it("charges comprises (calcul d'origine) : 7 % de tout l'encaissé", () => {
    expect(honorairesDe({ ...d, base: "charges_comprises" })).toEqual({ assietteCents: 86000, htCents: 6020, tvaCents: 1204 });
  });
  it("hors charges : 7 % de la seule part de loyer, les charges sont exclues", () => {
    expect(honorairesDe({ ...d, base: "hors_charges" })).toEqual({ assietteCents: 80000, htCents: 5600, tvaCents: 1120 });
  });
  it("un mandat sans charges donne le même résultat dans les deux bases", () => {
    const sans = { encaisseCents: 50000, loyerCents: 50000, tauxHonoraires: 5, tauxTva: 20 };
    expect(honorairesDe({ ...sans, base: "hors_charges" })).toEqual(honorairesDe({ ...sans, base: "charges_comprises" }));
  });
  it("arrondi au centime, demi vers le haut, comme la base (5,5 % de 333,33 €)", () => {
    expect(honorairesDe({ base: "charges_comprises", encaisseCents: 33333, loyerCents: 33333, tauxHonoraires: 5.5, tauxTva: 20 }).htCents).toBe(1833);
  });
  it("l'exemple affiché au mandat suit la base choisie", () => {
    expect(exempleBase("hors_charges", 7)).toContain("56,00 € HT");
    expect(exempleBase("charges_comprises", 7)).toContain("60,20 € HT");
  });
  it("le relevé d'un mandat « charges comprises » reste celui d'avant ; « hors charges » ajoute la ligne de la base", () => {
    const c = { encaisseCents: 86000, honorairesHtCents: 5600, tvaCents: 1120, depensesCents: 0, netCents: 79280, tauxHonoraires: 7, tauxTva: 20 };
    expect(lignesCrg(c)).toHaveLength(5);
    expect(lignesCrg({ ...c, base: "charges_comprises", assietteCents: 86000 })).toHaveLength(5);
    expect(lignesCrg({ ...c, base: "hors_charges", assietteCents: 80000 })[1]).toEqual(["Base des honoraires (hors charges)", "800,00 €"]);
  });
});

describe("période de loyer réglée par chaque encaissement", () => {
  const sept: Imputation = { nature: "loyer", periode_debut: "2024-09-01", periode_fin: "2024-09-30", montant_cents: 50000, solde: true };
  const oct: Imputation = { nature: "loyer", periode_debut: "2024-10-01", periode_fin: "2024-10-31", montant_cents: 50000, solde: true };
  it("un paiement qui règle un mois : « réglant septembre 2024 »", () => {
    expect(libelleReglement([sept])).toBe("réglant septembre 2024");
  });
  it("un règlement partiel est dit, avec son montant", () => {
    expect(libelleReglement([{ ...sept, montant_cents: 30000, solde: false }])).toBe("réglant septembre 2024 en partie (300,00 €)");
  });
  it("plusieurs périodes réglées par un même paiement : une mention claire, montants à l'appui", () => {
    expect(libelleReglement([{ ...sept, montant_cents: 20000 }, oct, { nature: "loyer", periode_debut: "2024-11-01", periode_fin: "2024-11-30", montant_cents: 20000, solde: false }]))
      .toBe("réglant septembre 2024 (200,00 €), octobre 2024 (500,00 €) et novembre 2024 en partie (200,00 €)");
  });
  it("un mois partiel (début de bail) se nomme par ses dates", () => {
    expect(libelleReglement([{ ...sept, periode_debut: "2024-09-15", montant_cents: 25000 }])).toBe("réglant du 15 au 30 septembre 2024");
  });
  it("la régularisation de charges se reconnaît", () => {
    expect(libelleReglement([{ nature: "regularisation", periode_debut: "2024-12-10", periode_fin: "2024-12-10", montant_cents: 4500, solde: true }])).toBe("réglant la régularisation de charges");
  });
  it("ce qui dépasse les loyers appelés est une avance, dite telle", () => {
    expect(libelleReglement([sept], 15000)).toBe("réglant septembre 2024 (500,00 €) et 150,00 € d'avance sur les loyers à venir");
    expect(libelleReglement([], 15000)).toBe("versé d'avance sur les loyers à venir (150,00 €)");
  });
  it("un compte rendu établi avant ce détail ne devine rien", () => {
    expect(libelleReglement(undefined)).toBe("");
    expect(libelleReglement([])).toBe("");
  });
  it("la ligne d'un encaissement donne la date, le logement, le locataire, le montant et la période", () => {
    const e = { date: "2026-11-06", lot: "Lot 2", locataire: "Tom Petit", montant_cents: 50000, imputations: [sept] };
    expect(ligneEncaissement(e)).toBe("Paiement du 6 novembre 2026, Lot 2, Tom Petit : 500,00 €, réglant septembre 2024");
  });
  it("hors charges, la ligne montre la part de loyer retenue et la part de charges", () => {
    const e = { date: "2026-11-06", lot: "Lot 1", locataire: null, montant_cents: 86000, loyer_cents: 80000, charges_cents: 6000, imputations: [sept] };
    expect(ligneEncaissement(e, "hors_charges")).toBe("Paiement du 6 novembre 2026, Lot 1 : 860,00 € (loyer 800,00 €, charges 60,00 €), réglant septembre 2024");
    expect(ligneEncaissement(e, "charges_comprises")).not.toContain("loyer 800,00");
  });
});

describe("dépôt de garantie : à part, jamais dans les honoraires ni les encaissements", () => {
  const depots = [{ date: "2026-10-05", lot: "Lot 1", locataire: "Léa Martin", montant_cents: 80000 }];
  it("indique le montant reçu et qui le conserve", () => {
    const p = paragrapheDepots(depots, 80000, "agence")!;
    expect(p).toContain("Dépôts de garantie reçus sur la période : 800,00 €");
    expect(p).toContain("5 octobre 2026, Lot 1, Léa Martin : 800,00 €");
    expect(p).toContain("Dépôt de garantie conservé par l'agence.");
    expect(p).toContain("Ils n'entrent ni dans la base des honoraires, ni dans les encaissements de loyer, ni dans le reversement.");
  });
  it("le propriétaire peut être le détenteur ; sans précision, le CRG le dit au lieu d'inventer", () => {
    expect(paragrapheDepots(depots, 80000, "proprietaire")).toContain("conservé par le propriétaire");
    expect(paragrapheDepots(depots, 80000, null)).toContain("n'est pas précisé au mandat");
  });
  it("aucun dépôt reçu : aucune mention", () => {
    expect(paragrapheDepots([], 0, "agence")).toBeNull();
  });
  it("dans le PDF, le dépôt est un paragraphe à part et le total à reverser ne le contient pas", () => {
    const c = composerCrg({
      numero: 3, mandatNumero: 12, proprietaire: "M. Paul Dupont", periodeDebut: "2026-10-01", periodeFin: "2026-10-31", faitLe: "2026-11-27",
      encaisseCents: 86000, depotsGarantieCents: 80000, honorairesHtCents: 5600, tvaCents: 1120, depensesCents: 0, netCents: 79280, reversementCents: 79280,
      tauxHonoraires: 7, tauxTva: 20, base: "hors_charges", assietteCents: 80000, depotDetenteur: "agence", depots_garantie: depots,
      encaissements: [{ date: "2026-10-04", lot: "Lot 1", locataire: "Léa Martin", montant_cents: 86000, loyer_cents: 80000, charges_cents: 6000,
        imputations: [{ nature: "loyer", periode_debut: "2026-10-01", periode_fin: "2026-10-31", montant_cents: 86000, solde: true }] }],
      depenses: [],
    });
    const texte = c.paragraphes.join("\n");
    expect(texte).toContain("du loyer hors charges encaissé");
    expect(texte).toContain("- Paiement du 4 octobre 2026, Lot 1, Léa Martin : 860,00 € (loyer 800,00 €, charges 60,00 €), réglant octobre 2026.");
    expect(texte).toContain("Dépôt de garantie conservé par l'agence.");
    expect(c.lignes.map(([, v]) => v)).toEqual(["860,00 €", "800,00 €", "−56,00 €", "−11,20 €", "0,00 €", "792,80 €"]);
    expect(c.lignes.flat().join(" ")).not.toContain("800,00 € de dépôt");
  });
});

describe("génération en lot : jamais de doublon", () => {
  it("deux périodes se chevauchent dès qu'un jour est commun (bornes comprises)", () => {
    const octobre = { debut: "2026-10-01", fin: "2026-10-31" };
    expect(periodesSeChevauchent(octobre, { debut: "2026-10-31", fin: "2026-11-30" })).toBe(true);
    expect(periodesSeChevauchent(octobre, { debut: "2026-11-01", fin: "2026-11-30" })).toBe(false);
    expect(periodesSeChevauchent(octobre, { debut: "2026-09-15", fin: "2026-10-01" })).toBe(true);
    expect(periodesSeChevauchent(octobre, { debut: "2026-10-10", fin: "2026-10-12" })).toBe(true);
  });
  it("la période proposée par défaut est le mois qui vient de s'achever", () => {
    expect(moisPrecedent("2026-11-30")).toEqual(["2026-10-01", "2026-10-31"]);
    expect(moisPrecedent("2027-01-05")).toEqual(["2026-12-01", "2026-12-31"]);
    expect(moisPrecedent("2028-03-01")).toEqual(["2028-02-01", "2028-02-29"]);
  });
  const ligne = (n: number) => ({ mandat_id: `m${n}`, numero: n, proprietaire: `Propriétaire ${n}` });
  const generation: ResultatGeneration = {
    generes: [{ ...ligne(1), crg_id: "c1", crg_numero: 5 }, { ...ligne(2), crg_id: "c2", crg_numero: 6 }],
    deja: [{ ...ligne(4), crg_numero: 1 }], sans_mouvement: [ligne(3)], echecs: [],
  };
  const bilan = { envoyes: 0, sansAdresse: 0, echecs: 0, nonConfigure: 0, restants: 0, deposes: 0, tracesManquantes: 0 };
  it("le récapitulatif donne X générés, Y envoyés, Z sans adresse, W en échec", () => {
    const t = recapitulatifLot(generation, { ...bilan, envoyes: 1, sansAdresse: 1 }, true);
    expect(t.startsWith("2 générés, 1 envoyé, 1 sans adresse, 0 en échec.")).toBe(true);
  });
  it("les mandats déjà établis sont signalés comme ignorés, sans doublon", () => {
    const t = recapitulatifLot(generation, null, false);
    expect(t).toContain("1 compte rendu déjà établi pour cette période (ignoré, aucun doublon)");
    expect(t).toContain("1 mandat sans mouvement sur la période (non généré)");
    expect(t.startsWith("2 générés, 0 envoyé, 0 sans adresse, 0 en échec.")).toBe(true);
  });
  it("un échec de génération est compté et expliqué sans arrêter le reste", () => {
    const t = recapitulatifLot({ ...generation, generes: [generation.generes[0]], echecs: [{ ...ligne(2), message: "La période du 30/11/2026 est clôturée." }] }, null, false);
    expect(t.startsWith("1 généré, 0 envoyé, 0 sans adresse, 1 en échec.")).toBe(true);
    expect(t).toContain("Mandat n° 2, Propriétaire 2 : La période du 30/11/2026 est clôturée.");
  });
  it("envoi d'e-mails non activé : l'agence est prévenue, rien n'est perdu", () => {
    const t = recapitulatifLot(generation, { ...bilan, nonConfigure: 2 }, true);
    expect(t).toContain("L'envoi d'e-mails n'est pas encore activé sur ce site");
    expect(t).toContain("2 comptes rendus restent « à envoyer »");
    expect(t).toContain("bien générés");
  });
});

describe("envoi par lot aux propriétaires", () => {
  const crg = (n: number, email: string | null, statutEnvoi: CrgAEnvoyer["statutEnvoi"] = "a_envoyer", espaceActif = false): CrgAEnvoyer =>
    ({ crgId: `c${n}`, numero: n, proprietaire: `P${n}`, email, statutEnvoi, espaceActif });
  const traces = () => { const l: [string, string][] = []; return { l, tracer: async (c: CrgAEnvoyer, e: string) => { l.push([c.crgId, e]); } }; };

  it("envoie, signale les propriétaires sans adresse (tracé une seule fois) et compte les échecs sans s'arrêter", async () => {
    const { l, tracer } = traces();
    const envoyer = vi.fn(async (c: { crgId: string }) => ({ reussi: c.crgId !== "c3" }));
    const b = await envoyerParLot([crg(1, "a@exemple.fr", "a_envoyer", true), crg(2, null), crg(3, "c@exemple.fr"), crg(4, "pas-une-adresse"), crg(5, "e@exemple.fr"), crg(6, "  ", "sans_adresse")], envoyer, tracer);
    expect(b).toMatchObject({ envoyes: 2, sansAdresse: 3, echecs: 1, nonConfigure: 0, restants: 0, deposes: 1 });
    expect(envoyer).toHaveBeenCalledTimes(3);
    expect(l).toEqual([["c2", "sans_adresse"], ["c4", "sans_adresse"], ["c1", "envoye"], ["c3", "echec"], ["c5", "envoye"]]);
  });
  it("envoi d'e-mails non configuré : on s'arrête, rien n'est tracé comme envoyé, les comptes rendus restent à envoyer", async () => {
    const { l, tracer } = traces();
    const envoyer = vi.fn(async () => ({ reussi: false, nonConfigure: true }));
    const b = await envoyerParLot([crg(1, "a@exemple.fr"), crg(2, null), crg(3, "c@exemple.fr")], envoyer, tracer);
    expect(b).toMatchObject({ envoyes: 0, echecs: 0, nonConfigure: 2, sansAdresse: 1 });
    expect(envoyer).toHaveBeenCalledTimes(1);
    expect(l).toEqual([["c2", "sans_adresse"]]);
  });
  it("une exception à l'envoi est un échec tracé, pas une perte de tout le lot", async () => {
    const { l, tracer } = traces();
    const b = await envoyerParLot([crg(1, "a@exemple.fr"), crg(2, "b@exemple.fr")], async (c) => { if (c.crgId === "c1") throw new Error("PDF illisible"); return { reussi: true }; }, tracer);
    expect(b).toMatchObject({ envoyes: 1, echecs: 1 });
    expect(l).toEqual([["c1", "echec"], ["c2", "envoye"]]);
  });
  it("une trace qui ne s'écrit pas est annoncée, et les envois suivants continuent", async () => {
    const b = await envoyerParLot([crg(1, "a@exemple.fr"), crg(2, "b@exemple.fr")], async () => ({ reussi: true }), async () => { throw new Error("base indisponible"); });
    expect(b).toMatchObject({ envoyes: 2, tracesManquantes: 2 });
  });
  it("au plus la limite par passage ; le reste est annoncé", async () => {
    const { tracer } = traces();
    const items = Array.from({ length: 5 }, (_, i) => crg(i + 1, `p${i}@exemple.fr`));
    const b = await envoyerParLot(items, async () => ({ reussi: true }), tracer, 3);
    expect(b).toMatchObject({ envoyes: 3, restants: 2 });
    expect(recapitulatifLot(null, b, true)).toContain("2 comptes rendus restent à envoyer : relancez l'envoi pour continuer.");
  });
  it("l'e-mail annonce le compte rendu, et l'espace en ligne seulement s'il est ouvert", () => {
    const sans = courrielCrg({ agence: "Agence Test", periode: "octobre 2026", numeroMandat: 12, espaceActif: false });
    expect(sans.objet).toBe("Votre compte rendu de gestion, octobre 2026");
    expect(sans.texte).toContain("compte rendu de gestion d'octobre 2026, pour votre mandat n° 12");
    expect(sans.texte).not.toContain("espace propriétaire");
    expect(courrielCrg({ agence: "Agence Test", periode: "octobre 2026", numeroMandat: 12, espaceActif: true }).texte).toContain("espace propriétaire");
  });
});

describe("le PDF du compte rendu", () => {
  it("se dessine sans erreur de caractères, avec périodes réglées et dépôt de garantie, et tient sur peu de pages", async () => {
    const { documentEnPdf } = await import("../quittance-pdf");
    const { PDFDocument } = await import("pdf-lib");
    const encaissements = Array.from({ length: 24 }, (_, i) => ({
      date: `2026-10-${String((i % 28) + 1).padStart(2, "0")}`, lot: `Lot ${i + 1}`, locataire: "Léa Martin", montant_cents: 86000, loyer_cents: 80000, charges_cents: 6000,
      imputations: [{ nature: "loyer" as const, periode_debut: "2026-10-01", periode_fin: "2026-10-31", montant_cents: 86000, solde: true }],
    }));
    const c = composerCrg({
      numero: 7, mandatNumero: 3, proprietaire: "M. Paul Dupont", periodeDebut: "2026-10-01", periodeFin: "2026-10-31", faitLe: "2026-11-30",
      encaisseCents: 86000 * 24, depotsGarantieCents: 80000, honorairesHtCents: 134400, tvaCents: 26880, depensesCents: 0, netCents: 1902720, reversementCents: 1902720,
      tauxHonoraires: 7, tauxTva: 20, base: "hors_charges", assietteCents: 80000 * 24, depotDetenteur: "proprietaire",
      depots_garantie: [{ date: "2026-10-05", lot: "Lot 1", locataire: "Léa Martin", montant_cents: 80000 }], encaissements, depenses: [],
    });
    const pdf = await documentEnPdf(c, { nom: "Agence Test", adresse: "1 rue du Port, 34000 Montpellier" }, "M. Paul Dupont", "2 rue des Lilas, 34000 Montpellier", undefined);
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeLessThanOrEqual(2);
  });
});
