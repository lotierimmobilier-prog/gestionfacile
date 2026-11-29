// Photos libres de droit des guides et du blog. Chaque photo vient de Wikimedia Commons, sous licence Creative Commons : l'auteur,
// la licence et le lien vers la page source s'affichent sous l'image (c'est la condition de ces licences). Fichiers redimensionnés dans /public/blog.
// Une photo ne montre ni visage reconnaissable ni marque mise en avant. Le texte alternatif décrit ce que l'on voit, il ne sert pas à bourrer de mots-clés.
export type Photo = { id: string; fichier: string; largeur: number; hauteur: number; description: string; auteur: string; licence: string; urlLicence: string; urlSource: string };
export type Illustration = Photo & { alt: string };

export const PHOTOS: Record<string, Photo> = {
  facade: { id: "facade", fichier: "/blog/facade-haussmannienne.webp", largeur: 1200, hauteur: 900, description: "Façade en pierre de taille d'un immeuble haussmannien à l'angle de deux rues, à Paris, sous un ciel dégagé",
    auteur: "Polymagou", licence: "CC BY-SA 4.0", urlLicence: "https://creativecommons.org/licenses/by-sa/4.0/deed.fr", urlSource: "https://commons.wikimedia.org/wiki/File:10_boulevard_Haussmann,_Paris_9e.jpg" },
  stylo: { id: "stylo", fichier: "/blog/stylo-et-feuille.webp", largeur: 1200, hauteur: 870, description: "Un stylo et son capuchon posés sur une feuille de papier à lignes",
    auteur: "Dzaky Adinata", licence: "CC BY-SA 4.0", urlLicence: "https://creativecommons.org/licenses/by-sa/4.0/deed.fr", urlSource: "https://commons.wikimedia.org/wiki/File:A_pen_on_paper.jpg" },
  billets: { id: "billets", fichier: "/blog/billets-euros.webp", largeur: 1200, hauteur: 851, description: "Des billets de 50 euros disposés en éventail",
    auteur: "Santeri Viinamäki", licence: "CC BY-SA 4.0", urlLicence: "https://creativecommons.org/licenses/by-sa/4.0/deed.fr", urlSource: "https://commons.wikimedia.org/wiki/File:50_euro_banknotes_20190226.jpg" },
  calculatrice: { id: "calculatrice", fichier: "/blog/calculatrice.webp", largeur: 1200, hauteur: 800, description: "Une calculatrice de bureau électronique",
    auteur: "Coyau", licence: "CC BY-SA 3.0", urlLicence: "https://creativecommons.org/licenses/by-sa/3.0/deed.fr", urlSource: "https://commons.wikimedia.org/wiki/File:Aurora_electronic_calculator_DT210_02.jpg" },
};

/** Quelle photo pour quelle page : par thème, jamais au hasard. */
const PAR_SLUG: Record<string, keyof typeof PHOTOS> = {
  // Guides
  "revision-loyer-irl": "calculatrice", "depot-de-garantie-montant": "billets", "quittance-de-loyer": "stylo", "regularisation-des-charges": "calculatrice",
  "conge-du-bailleur": "stylo", "preavis-du-locataire": "stylo", "etat-des-lieux": "stylo", "loyer-impaye-procedure": "billets",
  // Blog
  "interdiction-louer-logements-dpe-calendrier": "facade", "loi-le-meur-meubles-de-tourisme": "facade", "encadrement-des-loyers-villes-regles": "facade",
  "diagnostics-immobiliers-obligatoires-location": "facade", "mentions-obligatoires-annonce-location": "facade", "dossier-locataire-pieces-autorisees": "stylo",
  "irl-ou-trouver-l-indice-et-calendrier": "calculatrice", "bail-mobilite-regles": "stylo", "bail-etudiant-neuf-mois": "stylo", "colocation-bail-unique-ou-individuel": "facade",
  "location-vide-ou-meublee-comment-choisir": "facade", "bail-commercial-3-6-9-ilc": "calculatrice", "bail-meuble-inventaire-equipements-obligatoires": "stylo",
  "gli-ou-caution-comment-securiser-ses-loyers": "billets", "micro-foncier-ou-regime-reel": "calculatrice", "lmnp-meuble-micro-bic-ou-reel": "calculatrice",
  "sci-a-l-ir-ou-a-l-is-pour-louer": "calculatrice", "declarer-revenus-fonciers-formulaire-2044": "stylo", "taxe-fonciere-et-teom-qui-paie-quoi": "calculatrice",
  "assurance-pno-et-assurance-locataire": "facade",
};

/** La photo d'une page, avec son texte alternatif : la description de l'image, puis la page qu'elle accompagne (le texte est donc propre à chaque page). */
export function illustrationDe(slug: string, titre: string): Illustration | null {
  const photo = PHOTOS[PAR_SLUG[slug] ?? ""];
  if (!photo) return null;
  return { ...photo, alt: `${photo.description}. Illustration de l'article « ${titre} »` };
}
