// Identité de l'éditeur et de l'hébergeur, affichée dans les pages légales.
// Les valeurs viennent de l'environnement du serveur : elles se règlent à la mise en ligne, sans toucher au code.
// Une valeur absente s'affiche « à compléter » et fait échouer le contrôle avant lancement (npm run verifier:lancement).
const lire = (cle: string) => process.env[cle]?.trim() || null;

export const CHAMPS_EDITEUR = [
  ["EDITEUR_RAISON_SOCIALE", "Raison sociale"], ["EDITEUR_FORME_JURIDIQUE", "Forme juridique et capital"], ["EDITEUR_SIREN", "SIREN et RCS"],
  ["EDITEUR_ADRESSE", "Siège social"], ["EDITEUR_DIRECTEUR_PUBLICATION", "Directeur de la publication"], ["EDITEUR_CONTACT", "Adresse e-mail de contact"],
  ["HEBERGEUR_NOM", "Hébergeur"], ["HEBERGEUR_ADRESSE", "Adresse de l'hébergeur"],
] as const;

export const A_COMPLETER = "à compléter";
export const editeur = () => Object.fromEntries(CHAMPS_EDITEUR.map(([cle]) => [cle, lire(cle) ?? A_COMPLETER])) as Record<(typeof CHAMPS_EDITEUR)[number][0], string>;
export const contactEditeur = () => lire("EDITEUR_CONTACT");
