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
  if (!h || typeof h === "string" || !h.logo_base64 || !h.logo_type) return null;
  try {
    // Copie dans un tampon à part : pdf-lib lit mal le JPEG d'un Buffer de Node issu de la mémoire partagée (décalage ignoré).
    const octets = new Uint8Array(Buffer.from(h.logo_base64, "base64"));
    if (h.logo_type === "image/png") return await pdf.embedPng(octets);
    if (h.logo_type === "image/jpeg") return await pdf.embedJpg(octets);
    if (h.logo_type === "image/webp") {
      const sharp = (await import("sharp")).default;
      return await pdf.embedPng(new Uint8Array(await sharp(octets).png().toBuffer()));
    }
    return null;
  } catch (e) {
    console.error("[pdf] logo non utilisé :", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Dimensions du logo, réduit pour tenir dans la boîte en gardant ses proportions (jamais agrandi). */
export function tailleLogo(image: PDFImage, largeurMax: number, hauteurMax: number) {
  const echelle = Math.min(largeurMax / image.width, hauteurMax / image.height, 1);
  return { largeur: image.width * echelle, hauteur: image.height * echelle };
}
