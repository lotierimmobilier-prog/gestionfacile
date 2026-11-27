import { FAQ } from "@/contenu/faq";
import type { Guide } from "@/contenu/guides";
import { LOTS_GRATUITS } from "@/lib/offres";
import { DESCRIPTION, NOM_PRODUIT, URL_SITE } from "@/lib/produit";

/** Bloc de données structurées (schema.org). Le « < » est neutralisé pour ne jamais fermer la balise. */
export function JsonLd({ donnees }: { donnees: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(donnees).replace(/</g, "\\u003c") }} />;
}

const editeur = { "@type": "Organization", name: "LOTIER", url: URL_SITE };

export const donneesSite = () => ({
  "@context": "https://schema.org", "@type": "WebSite", name: NOM_PRODUIT, url: `${URL_SITE}/`, inLanguage: "fr-FR", publisher: editeur,
});

// Seul le prix de l'offre gratuite est publié : les autres tarifs ne sont pas encore fixés.
export const donneesLogiciel = () => ({
  "@context": "https://schema.org", "@type": "SoftwareApplication", name: NOM_PRODUIT, url: `${URL_SITE}/`,
  description: DESCRIPTION, applicationCategory: "BusinessApplication", operatingSystem: "Web", inLanguage: "fr-FR",
  offers: { "@type": "Offer", name: "Gratuit", price: "0", priceCurrency: "EUR", description: `Jusqu'à ${LOTS_GRATUITS} logements, sans limite de durée.` },
  publisher: editeur,
});

export const donneesFaq = () => ({
  "@context": "https://schema.org", "@type": "FAQPage",
  mainEntity: FAQ.map((q) => ({ "@type": "Question", name: q.question, acceptedAnswer: { "@type": "Answer", text: q.reponse } })),
});

export const donneesGuide = (g: Guide) => ({
  "@context": "https://schema.org", "@type": "Article", headline: g.titre, description: g.description, inLanguage: "fr-FR",
  datePublished: g.publieLe, dateModified: g.misAJourLe, mainEntityOfPage: `${URL_SITE}/guides/${g.slug}`,
  author: editeur, publisher: editeur, citation: g.sources.map((s) => s.url),
});

export const donneesFil = (etapes: { nom: string; chemin: string }[]) => ({
  "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: etapes.map((e, i) => ({ "@type": "ListItem", position: i + 1, name: e.nom, item: `${URL_SITE}${e.chemin}` })),
});
