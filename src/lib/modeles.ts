// Modèles de courriers : le texte d'origine du produit, et celui que le compte a réécrit.
// Un modèle est un texte libre ; une ligne vide sépare deux paragraphes ; les variables
// s'écrivent entre doubles accolades.
export const VARIABLES: Record<string, string> = {
  locataire: "nom du locataire", logement: "adresse du logement", montant: "somme restant due",
  depuis: "date du plus ancien impayé", bailleur: "votre nom ou celui de l'agence", date: "date de la lettre",
};
export type Modele = { titre: string; corps: string };
export const CODES_MODELES = ["relance_1", "relance_2", "relance_3", "relance_4"] as const;
export type CodeModele = (typeof CODES_MODELES)[number];

export const MODELES_ORIGINE: Record<CodeModele, Modele & { libelle: string; fichier: string }> = {
  relance_1: { libelle: "Relance simple", fichier: "rappel-loyer", titre: "Rappel de loyer", corps:
    "Sauf erreur de ma part, le loyer du logement situé {{logement}} n'est pas réglé en totalité. Il reste dû {{montant}}, le plus ancien impayé datant du {{depuis}}.\n\n" +
    "Il s'agit sans doute d'un oubli. Je vous remercie de bien vouloir régulariser dès réception de ce courrier, ou de me contacter si vous rencontrez une difficulté." },
  relance_2: { libelle: "Seconde relance", fichier: "second-rappel-loyer", titre: "Second rappel de loyer", corps:
    "Malgré mon précédent rappel, le loyer du logement situé {{logement}} reste impayé. Vous devez à ce jour {{montant}}, le plus ancien impayé datant du {{depuis}}.\n\n" +
    "Je vous demande de régler cette somme sans délai. Si vous traversez une difficulté passagère, prenez contact avec moi rapidement : un échéancier peut être convenu." },
  relance_3: { libelle: "Dernier rappel", fichier: "dernier-rappel-loyer", titre: "Dernier rappel avant mise en demeure", corps:
    "Mes deux rappels sont restés sans réponse. Vous restez devoir {{montant}} pour le logement situé {{logement}}, le plus ancien impayé datant du {{depuis}}.\n\n" +
    "Je vous demande de régler cette somme dès réception. Sans paiement ni nouvelle de votre part, je vous adresserai une mise en demeure par lettre recommandée." },
  relance_4: { libelle: "Mise en demeure", fichier: "mise-en-demeure", titre: "Mise en demeure de payer", corps:
    "Mes précédents rappels sont restés sans effet. Vous restez devoir {{montant}} au titre des loyers et charges du logement situé {{logement}}, le plus ancien impayé datant du {{depuis}}.\n\n" +
    "Par la présente, je vous mets en demeure de régler cette somme dans un délai de huit jours à compter de la réception de ce courrier.\n\n" +
    "À défaut, je me verrai dans l'obligation d'engager les démarches prévues par le bail et par la loi pour en obtenir le recouvrement." },
};

const MOTIF = /\{\{([^{}]*)\}\}/g;

/** Variables employées dans un texte et qui n'existent pas. */
export const variablesInconnues = (corps: string): string[] =>
  [...new Set([...corps.matchAll(MOTIF)].map((m) => m[1]).filter((v) => !(v in VARIABLES)))];

/** Dit ce qui empêche d'enregistrer un modèle, ou rien s'il est correct. */
export function defautModele(m: Modele): string | null {
  if (!m.titre.trim() || m.titre.trim().length > 120) return "Donnez un titre à la lettre (120 caractères au plus).";
  if (!m.corps.trim() || m.corps.trim().length > 4000) return "Le texte de la lettre est vide ou dépasse 4 000 caractères.";
  if (!m.corps.includes("{{montant}}")) return "Le texte doit contenir {{montant}} : une relance indique toujours la somme réclamée.";
  const inconnues = variablesInconnues(m.corps);
  if (inconnues.length) return `La variable {{${inconnues[0]}}} n'existe pas. Variables possibles : ${Object.keys(VARIABLES).join(", ")}.`;
  return null;
}

/** Remplace les variables et découpe le texte en paragraphes. */
export function remplirModele(corps: string, valeurs: Record<string, string>): string[] {
  return corps.replace(/\r\n/g, "\n").split(/\n\s*\n/).map((p) => p.trim().replace(/\s*\n\s*/g, " ").replace(MOTIF, (tout, v: string) => valeurs[v] ?? tout)).filter(Boolean);
}
