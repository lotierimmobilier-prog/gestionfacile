// Nom du produit : jamais écrit en dur ailleurs. Il se règle par la variable
// d'environnement NEXT_PUBLIC_NOM_PRODUIT tant que le nom définitif n'est pas arrêté.
export const NOM_PRODUIT = process.env.NEXT_PUBLIC_NOM_PRODUIT?.trim() || "Gestion Facile";
export const EDITEUR = "LOTIER, éditeur de solutions immobilières";
