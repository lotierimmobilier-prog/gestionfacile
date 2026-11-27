// Nom du produit : jamais écrit en dur ailleurs. La variable d'environnement
// NEXT_PUBLIC_NOM_PRODUIT permet de le changer sans toucher au code.
export const NOM_PRODUIT = process.env.NEXT_PUBLIC_NOM_PRODUIT?.trim() || "Quittancio";
export const EDITEUR = "LOTIER, éditeur de solutions immobilières";
