import { ARTICLES } from "@/contenu/blog";
import { NOM_PRODUIT, URL_SITE } from "@/lib/produit";

const echapper = (t: string) => t.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
const rfc822 = (iso: string) => new Date(`${iso}T08:00:00Z`).toUTCString();

// Flux RSS du blog : seuls les articles publiés.
export async function GET() {
  const items = ARTICLES.slice(0, 30).map((a) => `<item><title>${echapper(a.titre)}</title><link>${URL_SITE}/blog/${a.slug}</link><guid isPermaLink="true">${URL_SITE}/blog/${a.slug}</guid><pubDate>${rfc822(a.publieLe)}</pubDate><category>${echapper(a.categorie)}</category><description>${echapper(a.description)}</description></item>`).join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${echapper(`Blog ${NOM_PRODUIT}`)}</title><link>${URL_SITE}/blog</link><description>Réglementation, contrats, fiscalité et gestion d'une location.</description><language>fr-FR</language>${items}</channel></rss>`;
  return new Response(xml, { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
