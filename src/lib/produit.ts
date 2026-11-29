// Nom du produit : jamais écrit en dur ailleurs. La variable d'environnement
// NEXT_PUBLIC_NOM_PRODUIT permet de le changer sans toucher au code.
export const NOM_PRODUIT = process.env.NEXT_PUBLIC_NOM_PRODUIT?.trim() || "Quittancio";
export const EDITEUR = "LOTIER, éditeur de solutions immobilières";

/** Adresse publique du site, sans barre finale. Sert aux liens canoniques, au plan du site et aux données structurées. */
export const URL_SITE = (process.env.NEXT_PUBLIC_URL_SITE?.trim() || "https://quittancio.fr").replace(/\/+$/, "");
export const DEVISE = "Votre gestion locative simplifiée";
/** Présentation en une phrase ; `lots` : logements compris dans l'offre gratuite. */
export const description = (lots: number) =>
  `${NOM_PRODUIT} est un logiciel de gestion locative en ligne : loyers, quittances, révision annuelle, charges et aide à la déclaration. Gratuit jusqu'à ${lots} logement${lots > 1 ? "s" : ""}, sans limite de durée.`;
