// Espace de documents : ce qui est accepté. PDF légers seulement.
import { createHash } from "node:crypto";
import { formaterTaille } from "./taille";

export const PDF_MAX_OCTETS = 2 * 1024 * 1024;   // 2 Mo : un bail ou un état des lieux en texte tient dans quelques centaines de Ko

export const CATEGORIES = [
  { code: "bail", libelle: "Bail" }, { code: "etat_des_lieux", libelle: "État des lieux" }, { code: "assurance", libelle: "Assurance" },
  { code: "diagnostic", libelle: "Diagnostic" }, { code: "facture", libelle: "Facture ou devis" }, { code: "courrier", libelle: "Courrier" }, { code: "autre", libelle: "Autre" },
] as const;
export const libelleCategorie = (code: string) => CATEGORIES.find((c) => c.code === code)?.libelle ?? code;

export type Verdict = { ok: true; nom: string; empreinte: string } | { ok: false; erreur: string };

/** « Mon bail.pdf » : sans chemin ni caractère de contrôle, 200 caractères au plus, avec l'extension .pdf. */
export function nomDeFichier(brut: string): string {
  let nom = brut.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 196);
  if (!nom) nom = "document";
  return /\.pdf$/i.test(nom) ? nom : `${nom}.pdf`;
}

// Contenus actifs qu'un PDF de bailleur n'a aucune raison de porter : le fichier est refusé plutôt que stocké puis ouvert.
const CONTENU_ACTIF = /\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia)\b/;

export function verifierPdf(octets: Uint8Array, nomBrut: string): Verdict {
  if (octets.length === 0) return { ok: false, erreur: "Ce fichier est vide." };
  if (octets.length > PDF_MAX_OCTETS) return { ok: false, erreur: `Ce document pèse ${formaterTaille(octets.length)} : seuls les PDF légers (2 Mo au plus) sont acceptés. Compressez-le avant de le déposer.` };
  if (Buffer.from(octets.subarray(0, 5)).toString("latin1") !== "%PDF-") return { ok: false, erreur: "Seuls les fichiers PDF sont acceptés. Ce fichier n'en est pas un." };
  if (CONTENU_ACTIF.test(Buffer.from(octets).toString("latin1"))) return { ok: false, erreur: "Ce PDF contient du contenu actif (script ou fichier intégré) : il est refusé par sécurité. Réenregistrez-le en « PDF simple »." };
  return { ok: true, nom: nomDeFichier(nomBrut), empreinte: createHash("sha256").update(octets).digest("hex") };
}

export { formaterTaille } from "./taille";
