// Questions fréquentes. Une seule source : la page d'accueil, les données structurées
// (FAQPage) et llms.txt la lisent toutes les trois. Chaque réponse tient seule, sans
// renvoi à « ci-dessus » : c'est sous cette forme que les moteurs et les assistants la citent.

export type Question = { question: string; reponse: string };

/** `n` : logements compris dans l'offre gratuite. */
export const faq = (n: number): Question[] => [
  { question: "Quittancio est-il vraiment gratuit ?",
    reponse: `Oui, jusqu'à ${n} logement${n > 1 ? "s" : ""}, sans limite de durée et sans carte bancaire. Un garage ou un parking loué à part compte pour un logement. Au-delà, l'offre Plus prend le relais.` },
  { question: "Que se passe-t-il quand je dépasse la limite de l'offre gratuite ?",
    reponse: `L'offre gratuite comprend ${n} logement${n > 1 ? "s" : ""}. Au suivant, Quittancio vous présente l'offre Plus. Vos données restent intactes, et un logement vendu ou sorti de gestion libère une place.` },
  { question: "Y a-t-il une durée d'engagement ?",
    reponse: "Non. Les offres payantes n'ont aucune durée d'engagement : vous êtes libre d'arrêter quand vous le souhaitez, et vous pouvez télécharger une copie complète de vos données à tout moment." },
  { question: "À qui s'adresse Quittancio ?",
    reponse: "Aux particuliers qui louent un ou plusieurs logements, aux SCI et indivisions, et aux agences immobilières qui gèrent des biens pour le compte de propriétaires. Chacun a son offre : Gratuit, Plus et Pro Agence." },
  { question: "Quittancio convient-il à une SCI ou à une indivision ?",
    reponse: "Oui. Vous choisissez « SCI ou indivision » à l'ouverture du compte. Le compte est au nom de la société ou de l'indivision ; le suivi par associé (quotes-parts) n'est pas encore disponible." },
  { question: "Que propose l'offre Pro Agence ?",
    reponse: "Un nombre de logements sans limite, un essai de 30 jours, et la personnalisation de l'espace : couleur, logo et informations légales de l'agence. Elle ajoute les fonctions de la gestion pour compte de tiers : mandats, comptabilité mandant, honoraires et comptes rendus de gestion." },
  { question: "Quel est le lien avec Signabail et Constatio ?",
    reponse: "Les trois outils ont le même éditeur, LOTIER. Signabail rédige et fait signer le bail, Constatio réalise l'état des lieux, Quittancio suit la location ensuite : loyers, quittances, révision, charges." },
  { question: "Où mes données sont-elles hébergées ?",
    reponse: "Dans l'Union européenne. Chaque compte est cloisonné : un utilisateur ne voit que les données de son propre compte, et cette règle est appliquée par la base de données elle-même." },
  { question: "Quittancio remplace-t-il un comptable ou un juriste ?",
    reponse: "Non. Quittancio prépare vos documents et vos calculs et vous rappelle vos échéances ; c'est un outil d'aide. Pour une situation fiscale ou juridique particulière, demandez l'avis d'un professionnel." },
];
