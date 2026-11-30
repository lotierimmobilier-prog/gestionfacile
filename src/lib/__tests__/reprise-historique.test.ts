import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { composerAppelLoyer } from "../appel-loyer";
import { choisirReprises } from "../relances-choix";
import { finDeMois, lireMoisReprise, lireSoldeReprise, libelleSoldeReprise, moisPrecedent, phraseSoldeReprise, phrasesRecap, SOLDE_REPRISE_MAX_CENTS, type RecapReprise } from "../reprise-historique";
import { estAJour, lignesSolde, LIBELLE_A_VENIR, LIBELLE_EN_RETARD, soldeDepuisEcheances, soldeNul, versSolde, type SoldeLocation } from "../solde-location";
import { euros } from "../argent";

// Données fictives : un loyer de 1 000 € charges comprises.
const ech = (statut: "paye" | "partiel" | "en_retard" | "en_attente", reste: number, enRetard = statut === "en_retard" || (statut === "partiel" && reste > 0)) => ({ statut, reste_cents: reste, en_retard: enRetard });

describe("solde d'une location : un seul calcul, deux lignes bien distinctes", () => {
  it("cas du compte Pro Agence : 80 loyers échus et le loyer de décembre à venir ne se confondent plus", () => {
    const echeances = [...Array.from({ length: 80 }, () => ech("en_retard", 100000)), ech("en_attente", 125000, false)];
    const s = soldeDepuisEcheances(echeances);
    expect(s.enRetardCents).toBe(8_000_000);
    expect(s.aVenirCents).toBe(125000);
    // La liste affichait 81 250 € (tout confondu) quand la fiche affichait 80 000 € : désormais la même ligne partout.
    const solde: SoldeLocation = { ...soldeNul("b1"), enRetardCents: s.enRetardCents, aVenirCents: s.aVenirCents, soldeCents: 8_125_000 };
    expect(lignesSolde(solde)).toEqual([
      { code: "en_retard", libelle: "En retard (échu)", cents: 8_000_000 },
      { code: "a_venir", libelle: "À venir (appelé, non échu)", cents: 125000 },
    ]);
  });
  it("les libellés sont ceux demandés, identiques partout", () => {
    expect(LIBELLE_EN_RETARD).toBe("En retard (échu)");
    expect(LIBELLE_A_VENIR).toBe("À venir (appelé, non échu)");
  });
  it("une échéance payée ne compte nulle part ; un paiement partiel reste en retard pour son reste", () => {
    expect(soldeDepuisEcheances([ech("paye", 0, false), ech("partiel", 30000, true), ech("en_attente", 100000, false)])).toEqual({ enRetardCents: 30000, aVenirCents: 100000 });
  });
  it("sans échéance (loyers repris, rien d'appelé) : aucun retard, aucun à venir, rien à afficher sauf « À jour »", () => {
    expect(soldeDepuisEcheances([])).toEqual({ enRetardCents: 0, aVenirCents: 0 });
    expect(lignesSolde(soldeNul("b1"))).toEqual([]);
    expect(estAJour(soldeNul("b1"))).toBe(true);
  });
  it("un loyer à venir ne rend pas la location « en retard » ; une avance est annoncée à part", () => {
    const s: SoldeLocation = { ...soldeNul("b1"), aVenirCents: 65000, avanceCents: 12000 };
    expect(estAJour(s)).toBe(true);
    expect(lignesSolde(s).map((l) => l.code)).toEqual(["a_venir", "avance"]);
  });
  it("lit la vue de la base : textes numériques, valeurs absentes, montants jamais négatifs", () => {
    const s = versSolde({ bail_id: "b1", appele_cents: "8125000", recu_cents: 0, solde_cents: "8125000", en_retard_cents: "8000000", a_venir_cents: 125000, avance_cents: null, repris_cents: 0, repris_jusqu_au: null });
    expect(s).toMatchObject({ enRetardCents: 8_000_000, aVenirCents: 125000, avanceCents: 0, soldeCents: 8_125_000, reprisJusquAu: null });
    expect(versSolde({ bail_id: "b2", appele_cents: 0, recu_cents: 0, solde_cents: -5000, en_retard_cents: -1, a_venir_cents: null }).enRetardCents).toBe(0);
    // Ancienne vue (sans les nouvelles colonnes) : lecture tolérante.
    expect(versSolde({ bail_id: "b3", appele_cents: 100, recu_cents: 0, solde_cents: 100 }).aVenirCents).toBe(0);
  });
  it("les loyers repris, dont la reprise est annoncée, ne sont ajoutés à aucun total", () => {
    const s = versSolde({ bail_id: "b1", appele_cents: 65000, recu_cents: 0, solde_cents: 65000, en_retard_cents: 0, a_venir_cents: 65000, avance_cents: 0, repris_cents: 845000, repris_jusqu_au: "2026-10-31" });
    expect(s.reprisCents).toBe(845000);
    expect(s.enRetardCents + s.aVenirCents).toBe(s.soldeCents);
  });
});

describe("reprise de l'historique : lecture de la saisie", () => {
  it("le mois par défaut est le mois précédent, y compris en janvier", () => {
    expect(moisPrecedent("2026-11-30")).toBe("2026-10");
    expect(moisPrecedent("2026-01-02")).toBe("2025-12");
  });
  it("lit un mois (champ « mois » ou date complète), refuse le futur et le texte illisible", () => {
    expect(lireMoisReprise("2026-10", "2026-11-30")).toBe("2026-10-01");
    expect(lireMoisReprise("2026-10-15", "2026-11-30")).toBe("2026-10-01");
    expect(lireMoisReprise("2026-11", "2026-11-30")).toBe("2026-11-01");
    expect(lireMoisReprise("2026-12", "2026-11-30")).toBeNull();
    expect(lireMoisReprise("2027-01", "2026-11-30")).toBeNull();
    expect(lireMoisReprise("octobre", "2026-11-30")).toBeNull();
    expect(lireMoisReprise("2026-13", "2026-11-30")).toBeNull();
    expect(lireMoisReprise("", "2026-11-30")).toBeNull();
  });
  it("lit le solde de reprise à la française : vide = 0, négatif = avance", () => {
    expect(lireSoldeReprise("")).toEqual({ cents: 0 });
    expect(lireSoldeReprise("0")).toEqual({ cents: 0 });
    expect(lireSoldeReprise("350")).toEqual({ cents: 35000 });
    expect(lireSoldeReprise("1 200,50 €")).toEqual({ cents: 120050 });
    expect(lireSoldeReprise("-120,5")).toEqual({ cents: -12050 });
    expect(lireSoldeReprise("−80")).toEqual({ cents: -8000 });
  });
  it("refuse un solde illisible ou démesuré, avec un message en français", () => {
    expect(lireSoldeReprise("beaucoup")).toMatchObject({ erreur: expect.stringContaining("montant lisible") });
    expect(lireSoldeReprise("12,345")).toMatchObject({ erreur: expect.any(String) });
    expect(lireSoldeReprise("1000000")).toMatchObject({ erreur: expect.stringContaining("un million") });
    expect(lireSoldeReprise("999999,99")).toEqual({ cents: SOLDE_REPRISE_MAX_CENTS });
  });
  it("fin de mois, bissextile compris", () => {
    expect(finDeMois("2026-10-15")).toBe("2026-10-31");
    expect(finDeMois("2028-02-01")).toBe("2028-02-29");
    expect(finDeMois("2026-02-10")).toBe("2026-02-28");
  });
});

describe("reprise de l'historique : libellés et récapitulatif", () => {
  const recap = (r: Partial<RecapReprise> = {}): RecapReprise => ({ jusquAu: "2026-10-31", nbEcheances: 13, totalCents: 845000, dontEncaisseCents: 0, premier: "2025-10-01", dernier: "2026-10-31", repriseActive: false, moisValable: true, ...r });
  it("la ligne s'appelle « Solde de reprise au [date] »", () => {
    expect(libelleSoldeReprise("2026-10-31")).toBe("Solde de reprise au 31 octobre 2026");
  });
  it("dit si le solde est dû, en avance ou nul", () => {
    expect(phraseSoldeReprise(35000, "2026-10-31")).toContain("350,00 € dus par le locataire");
    expect(phraseSoldeReprise(-12000, "2026-10-31")).toContain("120,00 € d'avance");
    expect(phraseSoldeReprise(0, "2026-10-31")).toContain("aucun");
  });
  it("le récapitulatif donne le nombre de loyers et le montant, et promet l'annulation", () => {
    const t = phrasesRecap(recap(), 0, "2026-11-30").join(" ");
    expect(t).toContain("13 loyers seront déclarés réglés avant la gestion");
    expect(t).toContain(euros(845000));
    expect(t).toContain("ni en retard, ni en encaissements");
    expect(t).toContain("annuler");
  });
  it("prévient quand des paiements étaient déjà imputés sur ces loyers", () => {
    expect(phrasesRecap(recap({ dontEncaisseCents: 65000 }), 0, "2026-11-30").join(" ")).toContain("650,00 € déjà encaissés");
    expect(phrasesRecap(recap(), 0, "2026-11-30").join(" ")).not.toContain("déjà encaissés");
  });
  it("sans loyer antérieur, seul le solde de reprise est annoncé ; au singulier pour un seul loyer", () => {
    expect(phrasesRecap(recap({ nbEcheances: 0, totalCents: 0 }), 5000, "2026-11-30")[0]).toContain("seul le solde de reprise");
    expect(phrasesRecap(recap({ nbEcheances: 1, totalCents: 65000 }), 0, "2026-11-30")[0]).toContain("1 loyer seront");
  });
  it("le solde de reprise du mois en cours n'est jamais daté dans le futur", () => {
    expect(phrasesRecap(recap({ jusquAu: "2026-11-30" }), 5000, "2026-11-15").join(" ")).toContain("au 15 novembre 2026");
  });
});

describe("appel de loyer : le reste dû sur les échéances précédentes et le total à payer", () => {
  const base = { bailleur: { nom: "Jérôme Bouba", adresse: "1 rue X, 34500 Béziers" }, periodeDebut: "2026-12-01", periodeFin: "2026-12-31", dateEcheance: "2026-12-01",
    loyerCents: 65000, chargesCents: 5000, aide: null, arrieresCents: 0, paiement: null, reference: "Loyer décembre", faitLe: "2026-11-25" };
  it("sans arriéré, le document ne parle pas de reste dû", () => {
    const a = composerAppelLoyer(base);
    expect(JSON.stringify(a)).not.toContain("Reste dû");
    expect(a.lignes.at(-1)?.[0]).toBe("Montant prévisionnel à payer par vous");
    expect(a.aPayerCents).toBe(70000);
  });
  it("avec un arriéré : la ligne « Reste dû sur les échéances précédentes » puis le total à payer", () => {
    const a = composerAppelLoyer({ ...base, arrieresCents: 130000 });
    expect(a.lignes).toContainEqual(["Montant du mois à payer", "700,00 €"]);
    expect(a.lignes).toContainEqual(["Reste dû sur les échéances précédentes", "1 300,00 €"]);
    expect(a.lignes.at(-1)).toEqual(["Total à payer", "2 000,00 €"]);
    expect(a.aPayerCents).toBe(200000);
    expect(a.paragraphes.join(" ")).toContain("Reste dû sur les échéances précédentes : 1 300,00 €");
  });
  it("l'aide au logement prévisionnelle reste déduite du mois, jamais de l'arriéré", () => {
    const a = composerAppelLoyer({ ...base, aide: { organisme: "caf", cents: 25000 }, arrieresCents: 50000 });
    expect(a.lignes).toContainEqual(["Aide au logement prévisionnelle", "− 250,00 €"]);
    expect(a.lignes).toContainEqual(["Montant du mois à payer", "450,00 €"]);
    expect(a.aPayerCents).toBe(95000);
    expect(a.lignes.at(-1)).toEqual(["Total à payer", "950,00 €"]);
  });
  it("un mois déjà réglé avec un arriéré : seul l'arriéré reste à payer", () => {
    const a = composerAppelLoyer({ ...base, dejaRegleCents: 70000, arrieresCents: 20000 });
    expect(a.aPayerCents).toBe(20000);
    expect(a.lignes.at(-1)).toEqual(["Total à payer", "200,00 €"]);
  });
  it("un arriéré négatif ou nul n'est jamais affiché (les loyers repris n'en créent pas)", () => {
    expect(composerAppelLoyer({ ...base, arrieresCents: -5000 }).lignes.some(([l]) => l.startsWith("Reste dû"))).toBe(false);
    expect(composerAppelLoyer({ ...base, arrieresCents: 0 }).aPayerCents).toBe(70000);
  });
  it("le PDF tient sur UNE page avec arriéré, aide, déjà réglé, avance et mentions d'agence", async () => {
    const { documentEnPdf } = await import("../quittance-pdf");
    const { PDFDocument } = await import("pdf-lib");
    const mentions = { raison_sociale: "LOTIER", forme_juridique: "SARL", capital_social: "7 500 €", siret: "45211729400044", rcs: "BÉZIERS", tva_intracom: "FR19776787870", carte_pro_numero: "CPI8764567899876", carte_pro_delivree_par: "CCI HÉRAULT",
      garant_nom: "SOCAF", garant_adresse: "15 RUE BERTOLET 75005 PARIS", assureur_rcp: "SOCAF", mediateur: "MÉDIATION – VIVONS MIEUX ENSEMBLE", mediateur_adresse: "2 impasse de Beauregard, 54000 Nancy", mentions_libres: "" };
    const appel = composerAppelLoyer({ ...base, aide: { organisme: "msa", cents: 13000 }, arrieresCents: 8_000_000, dejaRegleCents: 20000, avanceCents: 4000,
      paiement: { titulaire: "JEROME BOUBA", iban: "FR7610057191570002047490164", banque: "BANQUE POPULAIRE DU SUD" }, reference: "Loyer décembre 2026 Jérôme BOUBA" });
    for (const h of [undefined, mentions]) {
      const pdf = await documentEnPdf(appel, base.bailleur, "Jérôme BOUBA", "32 Av des Anciens Combattants, 11700 Capendu", h);
      expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);
    }
  });
});

describe("relances et alertes : jamais sur des loyers repris", () => {
  // Les loyers repris ne sont pas des échéances : la liste des baux en retard (celle de la vue echeances_etat) ne les contient jamais.
  it("un bail dont tous les loyers anciens sont repris n'a aucune échéance en retard : aucune relance n'est reprise pour lui", () => {
    const relances = [{ id: "r1", bail_id: "repris", organisation_id: "o1", niveau: 1, created_at: "2026-11-25T08:00:00Z" }];
    const bauxEnRetard = new Set<string>(); // le bail « repris » n'y figure pas
    expect(choisirReprises(relances, [], bauxEnRetard)).toEqual([]);
  });
  it("le calcul des soldes d'un bail repris ne contient aucun retard : de quoi déclencher une relance il n'y a pas", () => {
    expect(soldeDepuisEcheances([ech("en_attente", 70000, false)]).enRetardCents).toBe(0);
  });
});

describe("migrations 70 et 71 : additives, avec retour arrière, codes réservés", () => {
  const dossier = `${process.cwd()}/supabase`;
  const nom = ["20261127000070_reprise_historique.sql", "20261127000071_solde_location.sql"];
  it("chaque migration a son script de retour arrière", () => {
    for (const n of nom) expect(existsSync(`${dossier}/retour/${n}`), n).toBe(true);
  });
  it("seuls les codes GF330 à GF339 sont utilisés", () => {
    for (const n of nom) {
      const sql = readFileSync(`${dossier}/migrations/${n}`, "utf8");
      // Les codes des fonctions déjà là (GF021…) sont conservés ; tout code neuf est dans la plage réservée GF330 à GF339.
      for (const code of sql.match(/GF3\d{2}/g) ?? []) expect(Number(code.slice(2)), `${n} ${code}`).toBeLessThanOrEqual(339);
      for (const code of sql.match(/GF3\d{2}/g) ?? []) expect(Number(code.slice(2)), `${n} ${code}`).toBeGreaterThanOrEqual(330);
    }
  });
  it("aucune réécriture de données existantes : pas de update/delete de masse hors des fonctions, pas de drop de table", () => {
    for (const n of nom) {
      const sql = readFileSync(`${dossier}/migrations/${n}`, "utf8").replace(/\$\$[\s\S]*?\$\$/g, "$$$$");
      expect(sql, n).not.toMatch(/^\s*(update|delete from|truncate|drop table)\b/im);
    }
  });
  it("le retour de la migration 70 refuse de s'exécuter tant qu'une reprise est active", () => {
    expect(readFileSync(`${dossier}/retour/${nom[0]}`, "utf8")).toContain("Retour impossible");
  });
});

describe("part de l'aide au logement : l'avance reprise ouvre le flux des paiements", () => {
  // Faux client : chaque appel de requête rend la même chaîne, qui répond par les lignes de la table demandée.
  const faux = (tables: Record<string, unknown[]>) => ({
    from: (t: string) => { const q: Record<string, unknown> = {}; for (const m of ["select", "in", "eq", "is", "order"]) q[m] = () => q; q.then = (ok: (v: unknown) => unknown) => ok({ data: tables[t] ?? [], error: null }); return q; },
  });
  it("sans avance de reprise : la tranche des paiements est celle des échéances, comme avant", async () => {
    const { lirePartsAide } = await import("../part-aide");
    const client = faux({ echeances_etat: [{ id: "e1", bail_id: "b", periode_debut: "2026-11-01", nature: "loyer", paye_cents: 65000 }],
      paiements: [{ bail_id: "b", montant_cents: 25000, payeur: "caf" }, { bail_id: "b", montant_cents: 40000, payeur: "locataire" }], baux_soldes: [{ bail_id: "b", credit_reprise_cents: 0 }] });
    const parts = await lirePartsAide(client as never, ["b"]);
    expect(parts.get("e1")).toEqual({ aideCents: 25000, organisme: "caf" });
  });
  it("avec une avance de reprise de 300 € : elle règle d'abord, la CAF n'est pas créditée à sa place", async () => {
    const { lirePartsAide } = await import("../part-aide");
    const client = faux({ echeances_etat: [{ id: "e1", bail_id: "b", periode_debut: "2026-11-01", nature: "loyer", paye_cents: 65000 }],
      paiements: [{ bail_id: "b", montant_cents: 25000, payeur: "caf" }, { bail_id: "b", montant_cents: 40000, payeur: "locataire" }], baux_soldes: [{ bail_id: "b", credit_reprise_cents: 30000 }] });
    const parts = await lirePartsAide(client as never, ["b"]);
    // Les 650 € de l'échéance = 300 € d'avance + 250 € CAF + 100 € du locataire : la CAF y a versé 250 €.
    expect(parts.get("e1")).toEqual({ aideCents: 25000, organisme: "caf" });
    const client2 = faux({ echeances_etat: [{ id: "e1", bail_id: "b", periode_debut: "2026-11-01", nature: "loyer", paye_cents: 30000 }],
      paiements: [{ bail_id: "b", montant_cents: 25000, payeur: "caf" }], baux_soldes: [{ bail_id: "b", credit_reprise_cents: 30000 }] });
    // L'échéance de 300 € est réglée par la seule avance : aucune aide n'y est imputée.
    expect((await lirePartsAide(client2 as never, ["b"])).get("e1")).toEqual({ aideCents: 0, organisme: null });
  });
});
