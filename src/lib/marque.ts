// Marque de l'agence : couleur d'accent, logo, informations légales.
// Table organisation_marque ; réservée à l'offre Pro (la base le vérifie).

export type Marque = {
  couleur: string | null; logo_type: string | null; logo_base64: string | null;
  raison_sociale: string | null; forme_juridique: string | null; capital_social: string | null;
  siret: string | null; rcs: string | null; tva_intracom: string | null;
  adresse: string | null; code_postal: string | null; ville: string | null;
  telephone: string | null; email_contact: string | null;
  carte_pro_numero: string | null; carte_pro_delivree_par: string | null;
  garant_nom: string | null; garant_adresse: string | null; assureur_rcp: string | null; assureur_rcp_adresse: string | null;
  mediateur: string | null; mediateur_adresse: string | null; mentions_libres: string | null;
  signature_type?: string | null; signature_base64?: string | null; tampon_type?: string | null; tampon_base64?: string | null;
};

export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const LOGO_OCTETS_MAX = 200 * 1024;

const HEX = /^#[0-9a-f]{6}$/i;
const canaux = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

/** Rapport de contraste WCAG entre la couleur et le blanc (1 à 21). */
export function contrasteSurBlanc(hex: string): number {
  const [r, v, b] = canaux(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * v + 0.0722 * b + 0.05);
}

/** La couleur porte du texte blanc (boutons, plaques) : il faut au moins 4,5 de contraste. */
export const couleurAcceptable = (hex: string) => HEX.test(hex) && contrasteSurBlanc(hex) >= 4.5;

const melange = (hex: string, vers: number, part: number) =>
  `#${canaux(hex).map((c) => Math.round(c + (vers - c) * part).toString(16).padStart(2, "0")).join("")}`;

/** Teintes dérivées de la couleur : survol (plus foncée) et fond d'accent (très pâle). */
export function declinaisons(hex: string) {
  const base = hex.toLowerCase();
  return { base, fonce: melange(base, 0, 0.22), pale: melange(base, 255, 0.9) };
}

const siretLisible = (s: string) => s.replace(/^(\d{3})(\d{3})(\d{3})(\d{5})$/, "$1 $2 $3 $4");

/** Ligne de mentions légales pour le pied de page et les documents : seulement ce qui est renseigné. */
export function mentionsLegales(m: Partial<Marque>): string {
  const phrases: string[] = [];
  if (m.raison_sociale) {
    const forme = [m.forme_juridique, m.capital_social && `au capital de ${m.capital_social}`].filter(Boolean).join(" ");
    phrases.push([m.raison_sociale, forme].filter(Boolean).join(", "));
  }
  const immatriculation = [m.siret && `SIRET ${siretLisible(m.siret)}`, m.rcs && `RCS ${m.rcs}`, m.tva_intracom && `TVA ${m.tva_intracom}`].filter(Boolean);
  if (immatriculation.length) phrases.push(immatriculation.join(", "));
  if (m.carte_pro_numero) {
    phrases.push(`Carte professionnelle ${m.carte_pro_numero}${m.carte_pro_delivree_par ? ` délivrée par ${m.carte_pro_delivree_par}` : ""}`);
  }
  if (m.garant_nom) phrases.push(`Garantie financière : ${[m.garant_nom, m.garant_adresse].filter(Boolean).join(", ")}`);
  if (m.assureur_rcp) phrases.push(`Responsabilité civile professionnelle : ${[m.assureur_rcp, m.assureur_rcp_adresse].filter(Boolean).join(", ")}`);
  if (m.mediateur) phrases.push(`Médiateur de la consommation : ${[m.mediateur, m.mediateur_adresse].filter(Boolean).join(", ")}`);
  return phrases.map((p) => `${p}.`).join(" ");
}
