import { faq } from "@/contenu/faq";
import { ARTICLES } from "@/contenu/blog";
import { GUIDES } from "@/contenu/guides";
import { premierPrix, prixIllimite } from "@/lib/tarifs";
import { paliersPlus } from "@/lib/tarifs-serveur";
import { lotsGratuits } from "@/lib/offre-gratuite";
import { EDITEUR, NOM_PRODUIT, URL_SITE, description } from "@/lib/produit";

// llms.txt : présentation du site rédigée pour les assistants (format llmstxt.org).
// Faits courts, vérifiables, sans slogan. Produit à partir des mêmes sources que les pages.

export async function GET() {
  const n = await lotsGratuits();
  const paliers = await paliersPlus();
  const euros = (c: number | null) => (c === null ? "" : `${(c / 100).toFixed(2).replace(".", ",").replace(/,00$/, "")} €`);
  const texte = `# ${NOM_PRODUIT}

> ${description(n)}

Éditeur : ${EDITEUR}. Langue : français. Droit applicable : droit français du bail d'habitation.

## En bref

- Nature : logiciel de gestion locative en ligne (application web, utilisable sur téléphone).
- Public : particuliers bailleurs, SCI et indivisions, agences immobilières (gestion pour compte de tiers).
- Offre Gratuit : ${n} logement${n > 1 ? "s" : ""}, sans limite de durée, sans carte bancaire.
- Offre Plus : au-delà de ${n} logement${n > 1 ? "s" : ""}, pour les particuliers et les SCI. ${paliers.length ? `Prix mensuel TTC selon le nombre de logements, de ${euros(premierPrix(paliers))} à ${euros(prixIllimite(paliers))} pour des logements illimités.` : "Tarif non encore publié."}
- Offre Pro Agence : logements sans limite, essai de 30 jours, couleur, logo et informations légales de l'agence. Tarif non encore publié.
- Produits liés, du même éditeur : Signabail (rédaction et signature du bail), Constatio (état des lieux).
- ${NOM_PRODUIT} est un outil d'aide : il ne remplace ni un comptable ni un juriste.

## Pages

- [Présentation](${URL_SITE}/) : ce que fait l'outil, pour qui, offres, questions fréquentes.
- [Pour les pros](${URL_SITE}/pour-les-pros) : l'offre Pro Agence : mandats, comptes rendus de gestion, espace propriétaire, banque, garantie des loyers impayés, marque et mentions légales.
- [Guides](${URL_SITE}/guides) : règles du bail d'habitation, avec leurs sources officielles.
${GUIDES.map((g) => `- [${g.titre}](${URL_SITE}/guides/${g.slug}) : ${g.description}`).join("\n")}
${ARTICLES.length ? `- [Blog](${URL_SITE}/blog) : réglementation, contrats, fiscalité et gestion d'une location, avec sources officielles.\n${ARTICLES.map((a) => `- [${a.titre}](${URL_SITE}/blog/${a.slug}) : ${a.description}`).join("\n")}\n` : ""}- [Créer un compte](${URL_SITE}/inscription)

## Questions fréquentes

${faq(n).map((q) => `### ${q.question}\n\n${q.reponse}`).join("\n\n")}

## Guides : l'essentiel

${GUIDES.map((g) => `### ${g.titre}\n\n${g.resume}\n\nSources : ${g.sources.map((s) => s.url).join(", ")}`).join("\n\n")}
${ARTICLES.length ? `
## Blog : l'essentiel

${ARTICLES.map((a) => `### ${a.titre}\n\n${a.resume}\n\nSources : ${a.sources.map((s) => s.url).join(", ")}`).join("\n\n")}
` : ""}`;
  return new Response(texte, { headers: { "content-type": "text/markdown; charset=utf-8" } });
}
