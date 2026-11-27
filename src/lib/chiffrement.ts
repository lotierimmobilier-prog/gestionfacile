// Chiffrement des coordonnées bancaires (AES-256-GCM). La clé vit dans la variable
// d'environnement CLE_CHIFFREMENT du serveur (64 caractères hexadécimaux), jamais en base :
// une copie de la base ne suffit pas à lire un IBAN.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function cle(hex?: string): Buffer {
  const valeur = hex ?? process.env.CLE_CHIFFREMENT ?? "";
  if (!/^[0-9a-f]{64}$/i.test(valeur)) throw new Error("CLE_CHIFFREMENT absente ou mal formée : 64 caractères hexadécimaux attendus.");
  return Buffer.from(valeur, "hex");
}

/** Rend « iv.sceau.donnees » en base64. */
export function chiffrer(clair: string, cleHex?: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cle(cleHex), iv);
  const donnees = Buffer.concat([c.update(clair, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), donnees].map((b) => b.toString("base64")).join(".");
}

export function dechiffrer(chiffre: string, cleHex?: string): string {
  const [iv, sceau, donnees] = chiffre.split(".").map((p) => Buffer.from(p, "base64"));
  const d = createDecipheriv("aes-256-gcm", cle(cleHex), iv);
  d.setAuthTag(sceau);
  return Buffer.concat([d.update(donnees), d.final()]).toString("utf8");
}
