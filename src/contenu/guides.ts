// Guides pratiques. Chaque règle de droit renvoie à sa source officielle, avec la date
// à laquelle nous l'avons consultée. Un guide ne se publie pas sans source.
export type Guide = {
  slug: string; titre: string; description: string;
  /** Réponse courte, placée en tête : c'est elle que les moteurs et les assistants reprennent. */
  resume: string;
  sections: { titre: string; paragraphes: string[]; liste?: string[] }[];
  sources: { libelle: string; url: string; consulteLe: string }[];
  publieLe: string; misAJourLe: string;
};

const GUIDES_DE_BASE: Guide[] = [
  {
    slug: "revision-loyer-irl",
    titre: "Réviser un loyer avec l'IRL : la formule et les délais",
    description: "Comment calculer la révision annuelle d'un loyer d'habitation avec l'indice de référence des loyers, dans quel délai, et quand elle est interdite.",
    resume: "Le nouveau loyer s'obtient en multipliant le loyer actuel par l'IRL du trimestre de référence et en divisant par l'IRL du même trimestre de l'année précédente. Le bailleur dispose d'un an pour demander la révision ; elle ne s'applique pas rétroactivement.",
    sections: [
      { titre: "À quelle condition peut-on réviser le loyer ?",
        paragraphes: ["Le loyer ne se révise en cours de bail que si le bail contient une clause de révision annuelle. La révision a lieu à la date prévue par le bail ou, à défaut, à sa date anniversaire."] },
      { titre: "La formule de calcul",
        paragraphes: [
          "Nouveau loyer = loyer actuel × IRL du trimestre de référence de l'année en cours ÷ IRL du même trimestre de l'année précédente.",
          "Le trimestre de référence est celui que le bail indique. S'il n'en indique pas, on retient le dernier indice publié à la date de signature du bail. Le résultat s'arrondit à la deuxième décimale la plus proche.",
          "Exemple : un loyer de 507,00 € révisé avec un indice passant de 144,51 à 145,77 devient 507 × 145,77 ÷ 144,51 = 511,42 €.",
        ] },
      { titre: "Le délai d'un an",
        paragraphes: ["Le bailleur peut demander la révision pendant l'année qui suit la date de révision. Elle ne s'applique qu'à partir de la demande, jamais rétroactivement. Passé ce délai d'un an, la révision de l'année est perdue."] },
      { titre: "Quand la révision est-elle interdite ?",
        paragraphes: ["La révision est interdite pour un logement classé F ou G au diagnostic de performance énergétique :"],
        liste: [
          "en métropole, lorsque le bail a été signé, renouvelé ou tacitement reconduit depuis le 24 août 2022 ;",
          "en Guadeloupe, en Guyane, en Martinique, à La Réunion et à Mayotte, depuis le 1er juillet 2024.",
        ] },
      { titre: "Ce que fait Quittancio",
        paragraphes: ["À la date de révision, Quittancio retrouve les deux indices, applique la formule et prépare la lettre au locataire. Si le logement est classé F ou G, il refuse la hausse et vous explique pourquoi. Vous validez d'un clic."] },
    ],
    sources: [
      { libelle: "Service-Public.fr, « Augmentation et révision du loyer en cours de bail d'habitation » (fiche vérifiée le 8 août 2025)",
        url: "https://www.service-public.gouv.fr/particuliers/vosdroits/F1311", consulteLe: "2026-11-27" },
      { libelle: "Service-Public.fr, « Indice de référence des loyers (IRL) »",
        url: "https://www.service-public.gouv.fr/particuliers/vosdroits/F13723", consulteLe: "2026-11-27" },
    ],
    publieLe: "2026-11-27", misAJourLe: "2026-11-27",
  },
  {
    slug: "depot-de-garantie-montant",
    titre: "Dépôt de garantie : montant maximal et retard de restitution",
    description: "Le plafond du dépôt de garantie pour une location vide, meublée ou en bail mobilité, et la majoration due si le bailleur le rend en retard.",
    resume: "Le dépôt de garantie ne peut pas dépasser 1 mois de loyer hors charges pour un logement vide et 2 mois pour un logement meublé. Il est interdit avec un bail mobilité. Rendu en retard, il est majoré de 10 % du loyer mensuel hors charges par mois de retard commencé.",
    sections: [
      { titre: "Le montant maximal",
        paragraphes: ["Lorsque le loyer se paie d'avance chaque mois, le bailleur peut demander un dépôt de garantie à la signature du bail. Son montant figure dans le bail et ne dépasse pas :"],
        liste: [
          "1 mois de loyer hors charges pour un logement vide ;",
          "2 mois de loyer hors charges pour un logement meublé.",
        ] },
      { titre: "Le bail mobilité",
        paragraphes: ["Avec un bail mobilité, le bailleur n'a pas le droit de demander de dépôt de garantie."] },
      { titre: "Pas d'augmentation en cours de bail",
        paragraphes: ["Le montant du dépôt de garantie ne peut être augmenté ni en cours de bail, ni à son renouvellement."] },
      { titre: "La restitution en retard",
        paragraphes: ["Si le dépôt n'est pas rendu dans le délai prévu, la somme due au locataire est augmentée de 10 % du loyer mensuel hors charges pour chaque mois de retard commencé. Cette majoration ne s'applique pas lorsque le retard vient de ce que le locataire n'a pas communiqué sa nouvelle adresse."] },
      { titre: "Ce que fait Quittancio",
        paragraphes: ["À la création du bail, Quittancio compare le dépôt saisi au plafond du type de location et bloque un montant trop élevé. Au départ du locataire, il vous rappelle l'échéance de restitution et prépare le décompte."] },
    ],
    sources: [
      { libelle: "Service-Public.fr, « Dépôt de garantie dans un bail d'habitation » (fiche vérifiée le 9 juin 2026)",
        url: "https://www.service-public.gouv.fr/particuliers/vosdroits/F31269", consulteLe: "2026-11-27" },
    ],
    publieLe: "2026-11-27", misAJourLe: "2026-11-27",
  },
];

import { GUIDES_SUPPLEMENT } from "./guides-supplement";

export const GUIDES: Guide[] = [...GUIDES_DE_BASE, ...GUIDES_SUPPLEMENT];
export const guideParSlug = (slug: string) => GUIDES.find((g) => g.slug === slug);
