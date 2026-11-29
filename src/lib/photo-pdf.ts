import { PDFDocument } from "pdf-lib";

// Photos dans l'espace de documents : elles entrent sous forme de PDF compact, pour garder la base légère.
// Réduite (1 600 pixels au plus), redressée selon l'appareil, sans aucune métadonnée (la position GPS d'une photo ne part jamais).

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const PHOTO_MAX_OCTETS = 12 * 1024 * 1024;   // une photo de téléphone, avant réduction
const COTE_MAX = 1600, QUALITE = 72, PIXELS_MAX = 40_000_000;

/** « IMG_1234.jpeg » devient « IMG_1234 » : l'extension .pdf est ajoutée plus loin. */
export const nomSansExtensionImage = (brut: string) => brut.replace(/\.(jpe?g|png|webp|heic|heif)$/i, "");

export type Photo = { ok: true; octets: Uint8Array; nom: string } | { ok: false; erreur: string };

/** Transforme une photo en PDF d'une page. Refuse ce qui n'est pas une vraie image, ou qui est démesuré. */
export async function photoEnPdf(octets: Uint8Array, type: string, nomBrut: string): Promise<Photo> {
  if (!PHOTO_TYPES.includes(type)) return { ok: false, erreur: "Ce format d'image n'est pas pris en charge. Déposez une photo JPEG, PNG ou WebP, ou un PDF." };
  if (octets.length === 0) return { ok: false, erreur: "Ce fichier est vide." };
  if (octets.length > PHOTO_MAX_OCTETS) return { ok: false, erreur: "Cette photo est trop lourde (12 Mo au plus). Réduisez-la ou prenez-la en qualité standard." };
  try {
    const sharp = (await import("sharp")).default;
    // .rotate() applique l'orientation de l'appareil ; sharp n'écrit aucune métadonnée en sortie.
    const jpeg = await sharp(octets, { limitInputPixels: PIXELS_MAX }).rotate().flatten({ background: "#ffffff" })
      .resize({ width: COTE_MAX, height: COTE_MAX, fit: "inside", withoutEnlargement: true }).jpeg({ quality: QUALITE, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    const pdf = await PDFDocument.create();
    pdf.setTitle(nomSansExtensionImage(nomBrut).slice(0, 120) || "Photo");
    const image = await pdf.embedJpg(new Uint8Array(jpeg.data));
    // Page A4, orientée comme la photo ; l'image est centrée avec une marge, jamais agrandie au-delà de la page.
    const paysage = image.width > image.height;
    const [lp, hp] = paysage ? [841.89, 595.28] : [595.28, 841.89];
    const marge = 24, echelle = Math.min((lp - 2 * marge) / image.width, (hp - 2 * marge) / image.height);
    const l = image.width * echelle, h = image.height * echelle;
    pdf.addPage([lp, hp]).drawImage(image, { x: (lp - l) / 2, y: (hp - h) / 2, width: l, height: h });
    return { ok: true, octets: await pdf.save(), nom: nomSansExtensionImage(nomBrut) };
  } catch (e) {
    console.error("[photo] conversion impossible :", e instanceof Error ? e.message : e);
    return { ok: false, erreur: "Cette image n'a pas pu être lue. Réessayez avec une autre photo, ou déposez un PDF." };
  }
}
