// Identité de l'éditeur et de l'hébergeur, affichée dans les pages légales.
// L'éditeur est le même que celui de Signabail (décision du dirigeant, 29 novembre 2026) : les valeurs par défaut
// reprennent ses mentions légales publiées. À revérifier sur le Kbis à chaque changement statutaire.
// Chaque valeur peut être remplacée par une variable d'environnement du serveur, sans toucher au code.
// Hébergement du site : Hostinger (décision du dirigeant, 29 novembre 2026) ; base de données : Supabase, région Europe (Irlande).
// Une valeur absente s'affiche
// « à compléter » et fait échouer le contrôle avant lancement (npm run verifier:lancement).
import { URL_SITE } from "@/lib/produit";

const lire = (cle: string) => process.env[cle]?.trim() || null;
const domaine = URL_SITE.replace(/^https?:\/\/(www\.)?/, "");

export const DEFAUTS_EDITEUR: Record<string, string> = {
  EDITEUR_RAISON_SOCIALE: "LOTIER",
  EDITEUR_FORME_JURIDIQUE: "SARL au capital de 7 500 €",
  EDITEUR_SIREN: "452 117 294 R.C.S. Béziers (SIRET 452 117 294 00044, TVA FR21452117294)",
  EDITEUR_ADRESSE: "40 rue Française, 34500 Béziers",
  EDITEUR_DIRECTEUR_PUBLICATION: "Jérôme Bouba",
  EDITEUR_CONTACT: `bonjour@${domaine}`,
  HEBERGEUR_NOM: "Hostinger International Ltd.",
  HEBERGEUR_ADRESSE: "61 Lordou Vironos Street, 6023 Larnaca, Chypre",
  EDITEUR_MEDIATEUR: "MÉDIATION – VIVONS MIEUX ENSEMBLE, 2 impasse de Beauregard, 54000 Nancy, www.mediation-vivons-mieux-ensemble.fr",
};

export const CHAMPS_EDITEUR = [
  ["EDITEUR_RAISON_SOCIALE", "Raison sociale"], ["EDITEUR_FORME_JURIDIQUE", "Forme juridique et capital"], ["EDITEUR_SIREN", "Immatriculation"],
  ["EDITEUR_ADRESSE", "Siège social"], ["EDITEUR_DIRECTEUR_PUBLICATION", "Directeur de la publication"], ["EDITEUR_CONTACT", "Adresse e-mail de contact"],
  ["EDITEUR_MEDIATEUR", "Médiateur de la consommation"], ["HEBERGEUR_NOM", "Hébergeur"], ["HEBERGEUR_ADRESSE", "Adresse de l'hébergeur"],
] as const;

export const A_COMPLETER = "à compléter";
export const editeur = () => Object.fromEntries(CHAMPS_EDITEUR.map(([cle]) => [cle, lire(cle) ?? DEFAUTS_EDITEUR[cle] ?? A_COMPLETER])) as Record<(typeof CHAMPS_EDITEUR)[number][0], string>;
export const contactEditeur = () => editeur().EDITEUR_CONTACT;
