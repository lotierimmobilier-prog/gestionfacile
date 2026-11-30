import { it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
it("un appel de loyer tient sur une seule page, même avec un solde dû et de longues mentions d'agence : la signature n'est jamais seule en page 2", async () => {
  const { composerAppelLoyer } = await import("../appel-loyer");
  const { documentEnPdf } = await import("../quittance-pdf");
  const { PDFDocument } = await import("pdf-lib");
  const nb = async (b: Uint8Array) => (await PDFDocument.load(b)).getPageCount();
  const b = { nom: "Jérôme BOUBA", adresse: "32 Av des Anciens Combattants, 11700 CAPENDU" };
  const appel = composerAppelLoyer({ bailleur: b, periodeDebut: "2026-12-01", periodeFin: "2026-12-31", dateEcheance: "2026-12-01", loyerCents: 60000, chargesCents: 3000, aide: { organisme: "msa", cents: 13000 }, arrieresCents: 25000,
    paiement: { titulaire: "JEROME BOUBA", iban: "FR7610057191570002047490164", banque: "BANQUE POPULAIRE DU SUD" }, reference: "Loyer décembre 2026 Jérôme BOUBA", faitLe: "2026-11-30" });
  const mentions = { raison_sociale: "LOTIER", forme_juridique: "SARL", capital_social: "7 500 €", siret: "45211729400044", rcs: "BÉZIERS", tva_intracom: "FR19776787870", carte_pro_numero: "CPI8764567899876", carte_pro_delivree_par: "CCI HÉRAULT",
    garant_nom: "SOCAF", garant_adresse: "15 RUE BERTOLET 75005 PARIS", assureur_rcp: "SOCAF", mediateur: "MÉDIATION – VIVONS MIEUX ENSEMBLE", mediateur_adresse: "2 impasse de Beauregard, 54000 Nancy", mentions_libres: "" };
  const p1 = await documentEnPdf(appel, b, "Jérôme BOUBA", "32 Av des Anciens Combattants, 11700 Capendu", undefined);
  const p2 = await documentEnPdf(appel, b, "Jérôme BOUBA", "32 Av des Anciens Combattants, 11700 Capendu", mentions);
  expect(await nb(p1)).toBe(1); expect(await nb(p2)).toBe(1);
});
