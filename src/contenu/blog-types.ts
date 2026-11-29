import type { Guide } from "./guides";

export const CATEGORIES_BLOG = ["Réglementation", "Contrats", "Fiscalité", "Gestion et risques"] as const;
export type CategorieBlog = (typeof CATEGORIES_BLOG)[number];

/**
 * Un article de blog : la même rigueur qu'un guide (réponse courte en tête, sections, sources officielles avec date de consultation),
 * plus une catégorie, des mots-clés et une foire aux questions reprise en données structurées.
 * `statut: "brouillon"` : écrit mais pas publié (introuvable sur le site, hors plan du site). Un article ne passe en « publie » qu'après relecture.
 */
export type Article = Guide & {
  categorie: CategorieBlog;
  motsCles: string[];
  faq: { question: string; reponse: string }[];
  statut: "brouillon" | "publie";
};
