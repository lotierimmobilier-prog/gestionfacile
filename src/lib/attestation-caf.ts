import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { adresseDe } from "@/components/logements";
import { dechiffrer } from "./chiffrement";
import { aujourdhuiParis, moisAnnee, periodeLisible } from "./dates";
import { signatureDe, tailleLogo, tamponDe, type Habillage } from "./logo-pdf";
import { lireLocation } from "./locations";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";
import type { EcheanceEtat } from "./types";

// Attestation de loyer pour la CAF ou la MSA : on remplit le VRAI formulaire officiel (Cerfa n° 10842*07, « Attestation de loyer »),
// embarqué dans public/caf, en posant les valeurs du dossier aux bonnes cases. Le bailleur relit, signe et envoie (caf.fr, courrier).
// Les coordonnées sont celles du formulaire officiel : si la CAF publie une nouvelle version, elles sont à revoir.

export type ChampsCaf = {
  bailleur: string; adresseBailleur: string; telephone: string; email: string; siret: string;
  locataire1: string; locataire2: string; enTitreDepuis: string; adresseLogement: string; surface: string;
  meuble: boolean; colocation: boolean; nbColocataires: string; moisEntree: string;
  loyerHC: string; charges: string; loyerCC: string; aJour: boolean; dernierLoyerAcquitte: string;
  versementDirect: boolean; decenceConforme: boolean; faitA: string; leDate: string; iban: string;
};

/** « 1234,5 » : centimes entiers vers « 1 234,50 », sans « € » (imprimé sur le formulaire). Espace ordinaire : la police du formulaire n'a pas l'espace fine. */
export const montantCaf = (cents: number) => (cents / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d),)/g, " ");
const dateFr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** La police du formulaire ne couvre que le latin-1 : tout autre caractère est retiré plutôt que de faire échouer le dessin. */
const sur = (t: string) => t.replace(/[\r\n]+/g, ", ").replace(/[^ -ÿ]/g, "");
const villeDe = (adresse: string) => /\b\d{5}\s+([A-Za-zÀ-ÿ' -]+)$/.exec(adresse.trim())?.[1].trim() ?? "";

/** Seuil du formulaire : un reste d'un euro au plus n'est pas un impayé (même tolérance que les quittances). */
const TOLERANCE_CENTS = 100;

/** Rassemble ce que le formulaire demande, à partir de la location. Introuvable pour un autre compte (règles d'accès de la base). */
export async function champsCaf(bailId: string, options: { versementDirect: boolean; decenceConforme: boolean }): Promise<ChampsCaf | null> {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const location = await lireLocation(bailId);
  if (!location) return null;
  const [{ data: lot }, { data: ech }, { data: org }] = await Promise.all([
    supabase.from("lots").select("surface_m2").eq("id", location.lot_id).maybeSingle(),
    supabase.from("echeances_etat").select("*").eq("bail_id", bailId).eq("nature", "loyer").order("periode_debut"),
    supabase.from("organisations").select("nom, adresse, code_postal, ville").eq("id", c.organisation.id).maybeSingle(),
  ]);
  const echeances = (ech ?? []) as EcheanceEtat[];
  const aujourdhui = aujourdhuiParis();
  const du = echeances.filter((e) => e.en_retard).reduce((s, e) => s + e.reste_cents, 0);
  const dernier = [...echeances].reverse().find((e) => e.statut === "paye" && e.date_echeance <= aujourdhui);
  const adresse = adresseDe(c.marque?.adresse ? c.marque : (org ?? { adresse: null, code_postal: null, ville: null }));

  let iban = "";
  if (options.versementDirect) {
    // L'IBAN n'est jamais en clair en base : la fonction rend le texte chiffré au seul propriétaire, et ce serveur le déchiffre.
    const { data: chiffre } = await supabase.rpc("iban_chiffre_pour_attestation", { p_org: c.organisation.id });
    if (typeof chiffre === "string" && chiffre) { try { iban = dechiffrer(chiffre).replace(/\s+/g, "").toUpperCase(); } catch { iban = ""; } }
  }
  const noms = location.locataires.map((p) => [p.prenom, p.nom].filter(Boolean).join(" ")).filter(Boolean);
  const total = location.loyer_cents + location.charges_cents;
  return {
    bailleur: c.marque?.raison_sociale || org?.nom || c.organisation.nom, adresseBailleur: adresse, telephone: c.marque?.telephone ?? "", email: c.marque?.email_contact || c.email || "",
    siret: c.marque?.siret ?? "", locataire1: noms[0] ?? "", locataire2: noms[1] ?? "", enTitreDepuis: dateFr(location.date_debut),
    adresseLogement: adresseDe(location.lot) || location.lot.designation, surface: lot?.surface_m2 != null ? String(lot.surface_m2).replace(".", ",") : "",
    meuble: location.type === "meuble", colocation: noms.length > 1, nbColocataires: noms.length > 1 ? String(noms.length) : "", moisEntree: moisAnnee(location.date_debut),
    loyerHC: montantCaf(location.loyer_cents), charges: location.charges_cents ? montantCaf(location.charges_cents) : "", loyerCC: montantCaf(total),
    aJour: du <= TOLERANCE_CENTS, dernierLoyerAcquitte: dernier ? periodeLisible(dernier.periode_debut, dernier.periode_fin) : "",
    versementDirect: options.versementDirect, decenceConforme: options.decenceConforme, faitA: villeDe(adresse), leDate: dateFr(aujourdhui), iban,
  };
}

export async function attestationCafPdf(f: ChampsCaf, habillage?: Habillage): Promise<Uint8Array> {
  const doc = await PDFDocument.load(await readFile(join(process.cwd(), "public", "caf", "cerfa-10842.pdf")));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const gras = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();
  const p1 = pages[0];
  const NOIR = rgb(0, 0, 0), MARINE = rgb(0.1, 0.22, 0.36);
  // Texte aux coordonnées du formulaire (haut = distance depuis le haut de la page) ; croix dans les cases Oui / Non.
  const texte = (page: (typeof pages)[number], t: string, x: number, haut: number, taille: number, couleur = NOIR, epais = false) => {
    if (t) page.drawText(sur(t), { x, y: page.getSize().height - haut - taille + 2, size: taille, font: epais ? gras : font, color: couleur });
  };
  const croix = (page: (typeof pages)[number], cx: number, haut: number) => page.drawText("X", { x: cx - 3, y: page.getSize().height - haut - 5, size: 7, font: gras, color: MARINE });

  texte(p1, f.bailleur, 354, 119, 8); texte(p1, f.adresseBailleur, 82, 131, 8); texte(p1, f.telephone, 100, 144, 8);
  texte(p1, f.email, 316, 157, 8); texte(p1, f.siret, 82, 170, 8);
  texte(p1, f.locataire1, 228, 184, 8); texte(p1, f.locataire2, 435, 184, 8); texte(p1, f.enTitreDepuis, 186, 197, 8);
  texte(p1, f.adresseLogement, 28, 210, 8);
  croix(p1, 286, 222); // pas une chambre sans WC
  texte(p1, f.surface, 237, 235, 8);
  if (f.colocation) { croix(p1, 238, 248); texte(p1, f.nbColocataires, 535, 248, 8); } else croix(p1, 273, 248);
  texte(p1, f.moisEntree, 259, 274, 8);
  texte(p1, f.loyerHC, 137, 287, 8); texte(p1, f.charges, 299, 287, 8);
  if (f.meuble) texte(p1, f.loyerCC, 498, 287, 8);
  if (f.aJour) croix(p1, 357, 340); else { croix(p1, 393, 340); texte(p1, f.dernierLoyerAcquitte, 382, 352, 8); }
  croix(p1, 202, 366); // pas de sous-location
  croix(p1, 276, 392); // pas d'hôtel ni de pension
  croix(p1, f.versementDirect ? 63 : 98, 522);
  croix(p1, f.decenceConforme ? 363 : 398, 534);
  texte(p1, f.faitA, 51, 648, 9, MARINE, true); texte(p1, f.leDate, 210, 648, 9, MARINE, true);

  const p2 = pages[1];
  if (p2) {
    texte(p2, f.bailleur, 248, 648, 8, MARINE, true); texte(p2, f.adresseBailleur, 68, 659, 8);
    if (f.versementDirect && f.iban) f.iban.match(/.{1,4}/g)?.forEach((g, i) => texte(p2, g, 120 + i * 37, 703, 7, MARINE, true));
    texte(p2, f.faitA, 35, 767, 8, MARINE, true); texte(p2, f.leDate, 165, 767, 8, MARINE, true);
  }
  // Signature et tampon de l'agence (offre Pro Agence), dans les cadres « Signature - cachet » du formulaire : la signature à gauche, le tampon à droite.
  const signature = await signatureDe(doc, habillage), tampon = await tamponDe(doc, habillage);
  const poser = (page: (typeof pages)[number] | undefined, cadre: { x: number; haut: number; largeur: number; hauteur: number }, tampons: { x: number; haut: number; largeur: number; hauteur: number }) => {
    if (!page) return;
    const h = page.getSize().height;
    if (signature) { const t = tailleLogo(signature, cadre.largeur, cadre.hauteur); page.drawImage(signature, { x: cadre.x, y: h - cadre.haut - t.hauteur, width: t.largeur, height: t.hauteur }); }
    if (tampon) { const t = tailleLogo(tampon, tampons.largeur, tampons.hauteur); page.drawImage(tampon, { x: tampons.x, y: h - tampons.haut - t.hauteur, width: t.largeur, height: t.hauteur }); }
  };
  // Cadre de la page 1 : de x 358 à 552, du haut 643 à 683 (le libellé occupe le haut). Cadre de la page 2 : de x 313 à 567, du haut 763 à 815.
  poser(p1, { x: 362, haut: 661, largeur: 140, hauteur: 20 }, { x: 508, haut: 646, largeur: 42, hauteur: 36 });
  poser(p2, { x: 318, haut: 787, largeur: 180, hauteur: 26 }, { x: 510, haut: 768, largeur: 52, hauteur: 44 });
  return doc.save();
}
