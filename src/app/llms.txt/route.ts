import { FAQ } from "@/contenu/faq";
import { GUIDES } from "@/contenu/guides";
import { LOTS_GRATUITS } from "@/lib/offres";
import { DESCRIPTION, EDITEUR, NOM_PRODUIT, URL_SITE } from "@/lib/produit";

// llms.txt : présentation du site rédigée pour les assistants (format llmstxt.org).
// Faits courts, vérifiables, sans slogan. Produit à partir des mêmes sources que les pages.
export const dynamic = "force-static";

export function GET() {
  const texte = `# ${NOM_PRODUIT}

> ${DESCRIPTION}

Éditeur : ${EDITEUR}. Langue : français. Droit applicable : droit français du bail d'habitation.

## En bref

- Nature : logiciel de gestion locative en ligne (application web, utilisable sur téléphone).
- Public : particuliers bailleurs, SCI et indivisions, agences immobilières (gestion pour compte de tiers).
- Offre Gratuit : ${LOTS_GRATUITS} logements, sans limite de durée, sans carte bancaire.
- Offre Plus : au-delà de ${LOTS_GRATUITS} logements, pour les particuliers et les SCI. Tarif non encore publié.
- Offre Pro Agence : logements sans limite, essai de 30 jours, couleur, logo et informations légales de l'agence. Tarif non encore publié.
- Produits liés, du même éditeur : Signabail (rédaction et signature du bail), Constatio (état des lieux).
- ${NOM_PRODUIT} est un outil d'aide : il ne remplace ni un comptable ni un juriste.

## Pages

- [Présentation](${URL_SITE}/) : ce que fait l'outil, pour qui, offres, questions fréquentes.
- [Guides](${URL_SITE}/guides) : règles du bail d'habitation, avec leurs sources officielles.
${GUIDES.map((g) => `- [${g.titre}](${URL_SITE}/guides/${g.slug}) : ${g.description}`).join("\n")}
- [Créer un compte](${URL_SITE}/inscription)

## Questions fréquentes

${FAQ.map((q) => `### ${q.question}\n\n${q.reponse}`).join("\n\n")}

## Guides : l'essentiel

${GUIDES.map((g) => `### ${g.titre}\n\n${g.resume}\n\nSources : ${g.sources.map((s) => s.url).join(", ")}`).join("\n\n")}
`;
  return new Response(texte, { headers: { "content-type": "text/markdown; charset=utf-8" } });
}
