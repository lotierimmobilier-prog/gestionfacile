// Les erreurs métier de la base portent un code « GFxxx » et un message rédigé
// pour l'utilisateur. Toute autre erreur est technique : on ne la montre pas.
export type ErreurLue = { message: string; versAbonnement: boolean };

const GENERIQUE = "L'action n'a pas pu aboutir. Réessayez ; si le problème continue, contactez-nous.";
const NON_AUTORISE = "Votre rôle ne permet pas cette action.";

export function lireErreur(erreur: { code?: string; message?: string } | null | undefined): ErreurLue {
  if (erreur?.code?.startsWith("GF") && erreur.message) {
    return { message: erreur.message, versAbonnement: erreur.code === "GF001" };
  }
  if (erreur?.code === "42501") return { message: NON_AUTORISE, versAbonnement: false };
  return { message: GENERIQUE, versAbonnement: false };
}
