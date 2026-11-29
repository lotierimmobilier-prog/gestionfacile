import { ARTICLES_1 } from "./blog-1";
import { ARTICLES_2 } from "./blog-2";
import { ARTICLES_3 } from "./blog-3";
import { CATEGORIES_BLOG, type Article } from "./blog-types";

// Le blog : articles pratiques sur la location et sa réglementation. Mêmes règles que les guides : une règle de droit ne s'écrit pas sans
// sa source officielle et sa date de consultation. Un article « brouillon » n'apparaît nulle part (page, plan du site, flux, llms.txt).
export const TOUS_LES_ARTICLES: Article[] = [...ARTICLES_1, ...ARTICLES_2, ...ARTICLES_3];

export const ARTICLES = TOUS_LES_ARTICLES.filter((a) => a.statut === "publie").sort((a, b) => b.publieLe.localeCompare(a.publieLe) || a.titre.localeCompare(b.titre, "fr"));
export const articleParSlug = (slug: string) => ARTICLES.find((a) => a.slug === slug);
export const articlesParCategorie = () => CATEGORIES_BLOG.map((c) => ({ categorie: c, articles: ARTICLES.filter((a) => a.categorie === c) })).filter((x) => x.articles.length > 0);
/** Articles proches : même catégorie d'abord, puis les plus récents. */
export const articlesLies = (a: Article, n = 3) =>
  ARTICLES.filter((x) => x.slug !== a.slug).sort((x, y) => Number(y.categorie === a.categorie) - Number(x.categorie === a.categorie)).slice(0, n);
export const dureeLecture = (a: Article) => {
  const mots = [a.resume, ...a.sections.flatMap((s) => [s.titre, ...s.paragraphes, ...(s.liste ?? [])])].join(" ").split(/\s+/).length;
  return Math.max(1, Math.round(mots / 200));
};
