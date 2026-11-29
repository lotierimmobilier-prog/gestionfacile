import type { PDFDocument, PDFImage } from "pdf-lib";

/** Ce qui habille un document : la couleur seule (ancienne forme), ou la marque du compte (couleur et logo). */
export type Habillage = string | null | undefined | ({ couleur?: string | null; logo_type?: string | null; logo_base64?: string | null } & Record<string, unknown>);

/** Les mentions légales de l'agence (société, SIRET, carte professionnelle, garant, assureur, médiateur) à imprimer en pied de page, ou « » sans marque. */
export const mentionsDe = (h: Habillage, calcul: (m: Record<string, unknown>) => string): string => (h && typeof h !== "string" ? calcul(h) : "");

export const couleurDe = (h: Habillage): string | null => (typeof h === "string" ? h : h?.couleur ?? null);

/**
 * Le logo du compte, prêt à être posé dans un PDF, ou null (pas de logo, image illisible : le document sort alors sans logo,
 * jamais en erreur). Le format PDF ne lit ni le WebP : il est converti en PNG au moment de l'emploi.
 */
export async function logoDe(pdf: PDFDocument, h: Habillage): Promise<PDFImage | null> {
  if (!h || typeof h === "string") return null;
  return imageDe(pdf, h.logo_type, h.logo_base64, "logo");
}

/** La signature et le tampon de l'agence (offre Pro Agence), ou null : le document sort alors sans, jamais en erreur. */
export async function signatureDe(pdf: PDFDocument, h: Habillage): Promise<PDFImage | null> {
  if (!h || typeof h === "string") return null;
  return imageDe(pdf, h.signature_type as string | null | undefined, h.signature_base64 as string | null | undefined, "signature");
}
export async function tamponDe(pdf: PDFDocument, h: Habillage): Promise<PDFImage | null> {
  if (!h || typeof h === "string") return null;
  return imageDe(pdf, h.tampon_type as string | null | undefined, h.tampon_base64 as string | null | undefined, "tampon");
}

async function imageDe(pdf: PDFDocument, type: string | null | undefined, base64: string | null | undefined, nom: string): Promise<PDFImage | null> {
  if (!base64 || !type) return null;
  try {
    // Copie dans un tampon à part : pdf-lib lit mal le JPEG d'un Buffer de Node issu de la mémoire partagée (décalage ignoré).
    const octets = new Uint8Array(Buffer.from(base64, "base64"));
    if (type === "image/png") return await pdf.embedPng(octets);
    if (type === "image/jpeg") return await pdf.embedJpg(octets);
    if (type === "image/webp") {
      const sharp = (await import("sharp")).default;
      return await pdf.embedPng(new Uint8Array(await sharp(octets).png().toBuffer()));
    }
    return null;
  } catch (e) {
    console.error(`[pdf] ${nom} non utilisé :`, e instanceof Error ? e.message : e);
    return null;
  }
}

/** Dimensions du logo, réduit pour tenir dans la boîte en gardant ses proportions (jamais agrandi). */
export function tailleLogo(image: PDFImage, largeurMax: number, hauteurMax: number) {
  const echelle = Math.min(largeurMax / image.width, hauteurMax / image.height, 1);
  return { largeur: image.width * echelle, hauteur: image.height * echelle };
}
