import type { MetadataRoute } from "next";
import { GUIDES } from "@/contenu/guides";
import { URL_SITE } from "@/lib/produit";

export default function sitemap(): MetadataRoute.Sitemap {
  const dernier = GUIDES.map((g) => g.misAJourLe).sort().at(-1);
  return [
    { url: `${URL_SITE}/`, lastModified: dernier, priority: 1 },
    { url: `${URL_SITE}/guides`, lastModified: dernier, priority: 0.7 },
    ...GUIDES.map((g) => ({ url: `${URL_SITE}/guides/${g.slug}`, lastModified: g.misAJourLe, priority: 0.8 })),
    { url: `${URL_SITE}/inscription`, priority: 0.5 },
    ...["conditions", "confidentialite", "mentions-legales"].map((p) => ({ url: `${URL_SITE}/${p}`, priority: 0.2 })),
  ];
}
