import { faq } from "@/contenu/faq";
import type { Article } from "@/contenu/blog-types";
import type { Guide } from "@/contenu/guides";
import { NOM_PRODUIT, URL_SITE, description } from "@/lib/produit";

/** Bloc de données structurées (schema.org). Le « < » est neutralisé pour ne jamais fermer la balise. */
export function JsonLd({ donnees }: { donnees: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(donnees).replace(/</g, "\\u003c") }} />;
}

const editeur = { "@type": "Organization", name: "LOTIER", url: URL_SITE };

export const donneesSite = () => ({
  "@context": "https://schema.org", "@type": "WebSite", name: NOM_PRODUIT, url: `${URL_SITE}/`, inLanguage: "fr-FR", publisher: editeur,
});

// Seul le prix de l'offre gratuite est publié : les autres tarifs ne sont pas encore fixés.
export const donneesLogiciel = (lots: number) => ({
  "@context": "https://schema.org", "@type": "SoftwareApplication", name: NOM_PRODUIT, url: `${URL_SITE}/`,
  description: description(lots), applicationCategory: "BusinessApplication", operatingSystem: "Web", inLanguage: "fr-FR",
  offers: { "@type": "Offer", name: "Gratuit", price: "0", priceCurrency: "EUR", description: `Jusqu'à ${lots} logement${lots > 1 ? "s" : ""}, sans limite de durée.` },
  publisher: editeur,
});

export const donneesFaq = (lots: number) => ({
  "@context": "https://schema.org", "@type": "FAQPage",
  mainEntity: faq(lots).map((q) => ({ "@type": "Question", name: q.question, acceptedAnswer: { "@type": "Answer", text: q.reponse } })),
});

export const donneesGuide = (g: Guide, image?: string) => ({
  "@context": "https://schema.org", "@type": "Article", headline: g.titre, description: g.description, inLanguage: "fr-FR",
  datePublished: g.publieLe, dateModified: g.misAJourLe, mainEntityOfPage: `${URL_SITE}/guides/${g.slug}`,
  author: editeur, publisher: editeur, citation: g.sources.map((s) => s.url), ...(image ? { image: `${URL_SITE}${image}` } : {}),
});

export const donneesFil = (etapes: { nom: string; chemin: string }[]) => ({
  "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: etapes.map((e, i) => ({ "@type": "ListItem", position: i + 1, name: e.nom, item: `${URL_SITE}${e.chemin}` })),
});

/** Article de blog : Article schema (mots-clés, sources citées) ; la foire aux questions est déclarée à part (FAQPage). */
export const donneesArticle = (a: Article, image?: string) => ({
  "@context": "https://schema.org", "@type": "Article", headline: a.titre, description: a.description, inLanguage: "fr-FR", keywords: a.motsCles.join(", "),
  articleSection: a.categorie, datePublished: a.publieLe, dateModified: a.misAJourLe, mainEntityOfPage: `${URL_SITE}/blog/${a.slug}`,
  author: editeur, publisher: editeur, citation: a.sources.map((s) => s.url), ...(image ? { image: `${URL_SITE}${image}` } : {}),
});
export const donneesFaqArticle = (a: Article) => ({
  "@context": "https://schema.org", "@type": "FAQPage",
  mainEntity: a.faq.map((q) => ({ "@type": "Question", name: q.question, acceptedAnswer: { "@type": "Answer", text: q.reponse } })),
});
