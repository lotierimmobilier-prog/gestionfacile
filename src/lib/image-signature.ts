
// Signature et tampon : on photographie ou on scanne sur une feuille blanche, et le serveur rend le fond transparent pour que l'image se pose sur le document
// sans cadre blanc. Les pixels clairs deviennent transparents, l'encre reste. Le résultat est un PNG léger (200 Ko au plus).
export const IMAGE_SIGNATURE_OCTETS_MAX = 200 * 1024;
export const ENTREE_OCTETS_MAX = 8 * 1024 * 1024;
const TYPES_ENTREE = ["image/png", "image/jpeg", "image/webp"];
export const typeEntreeValide = (t: string) => TYPES_ENTREE.includes(t);

/** Pixels RGBA (4 octets par pixel) : du blanc (luminosité ≥ 235) au transparent, un dégradé entre 200 et 235 pour des bords doux, l'encre intacte en dessous. */
export function rendreFondTransparent(rgba: Uint8Array): void {
  for (let i = 0; i < rgba.length; i += 4) {
    const lum = (rgba[i] + rgba[i + 1] + rgba[i + 2]) / 3;
    if (lum >= 235) rgba[i + 3] = 0;
    else if (lum > 200) rgba[i + 3] = Math.round(rgba[i + 3] * ((235 - lum) / 35));
  }
}

/** Image de l'utilisateur → PNG transparent, redimensionné pour tenir dans la limite. Null si l'image est illisible ou ne peut pas être allégée assez. */
export async function preparerSignature(entree: Uint8Array): Promise<{ type: "image/png"; base64: string } | null> {
  try {
    const sharp = (await import("sharp")).default;
    for (const largeur of [800, 600, 450, 320]) {
      const { data, info } = await sharp(Buffer.from(entree)).rotate().resize({ width: largeur, height: largeur, fit: "inside", withoutEnlargement: true })
        .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      rendreFondTransparent(data);
      const png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png({ compressionLevel: 9, palette: true }).toBuffer();
      if (png.length <= IMAGE_SIGNATURE_OCTETS_MAX) return { type: "image/png", base64: png.toString("base64") };
    }
    return null;
  } catch (e) {
    console.error("[signature] image non traitée :", e instanceof Error ? e.message : e);
    return null;
  }
}
