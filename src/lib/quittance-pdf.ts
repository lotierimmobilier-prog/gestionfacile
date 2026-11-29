import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { blocAdresse } from "./adresse-postale";
import { couleurDe, logoDe, tailleLogo, type Habillage } from "./logo-pdf";
import { NOM_PRODUIT } from "./produit";
import type { Quittance } from "./quittance";

/** Contenu d'un document A4 : un titre, des paragraphes, un tableau de montants, une mention finale. */
export type ContenuPdf = { titre: string; paragraphes: string[]; lignes: [string, string][]; mention: string };

const MARINE = rgb(1 / 255, 19 / 255, 49 / 255);
const NOIR = rgb(0, 0, 0), MM = 72 / 25.4;
const GRIS = rgb(85 / 255, 98 / 255, 116 / 255);

/** Coupe un texte en lignes qui tiennent dans la largeur donnée. */
function couper(texte: string, police: PDFFont, taille: number, largeur: number): string[] {
  const lignes: string[] = [];
  let courante = "";
  for (const mot of texte.split(/\s+/)) {
    const essai = courante ? `${courante} ${mot}` : mot;
    if (police.widthOfTextAtSize(essai, taille) > largeur && courante) { lignes.push(courante); courante = mot; } else courante = essai;
  }
  if (courante) lignes.push(courante);
  return lignes;
}
// La police standard ne connaît ni l'espace fine ni le signe moins typographique.
const net = (t: string) => t.replace(/[  ]/g, " ").replace(/−/g, "-");

/** Document en PDF A4, à la norme de courrier AFNOR : il se plie en trois dans une enveloppe à fenêtre. */
export async function documentEnPdf(q: ContenuPdf, bailleur: { nom: string; adresse: string }, locataire: string, logement: string, habillage?: Habillage) {
  const couleur = couleurDe(habillage);
  const pdf = await PDFDocument.create();
  pdf.setTitle(q.titre); pdf.setLanguage("fr-FR");
  const page = pdf.addPage([595.28, 841.89]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const gras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const accent = couleur && /^#[0-9a-f]{6}$/i.test(couleur)
    ? rgb(parseInt(couleur.slice(1, 3), 16) / 255, parseInt(couleur.slice(3, 5), 16) / 255, parseInt(couleur.slice(5, 7), 16) / 255)
    : rgb(4 / 255, 118 / 255, 192 / 255);
  const marge = 20 * MM, largeur = 595.28 - 2 * marge;
  const ecrire = (t: string, x: number, y: number, o: { police?: PDFFont; taille?: number; couleur?: ReturnType<typeof rgb> } = {}) =>
    page.drawText(net(t), { x, y, font: o.police ?? normal, size: o.taille ?? 11, color: o.couleur ?? MARINE });

  // Mise en page de lettre (AFNOR NF Z 11-001) : expéditeur en haut à gauche, destinataire dans la
  // fenêtre d'une enveloppe DL (fenêtre de 100 × 45 mm, à 20 mm du bord droit et 45 mm du haut).
  // Le bloc commence à 100 mm du bord gauche et 50 mm du haut, pour rester lisible si la feuille glisse.
  let y = 785;
  ecrire(bailleur.nom, marge, y, { police: gras, taille: 12 });
  for (const l of couper(bailleur.adresse, normal, 10.5, 190)) { y -= 15; ecrire(l, marge, y, { taille: 10.5, couleur: GRIS }); }
  let yd = 841.89 - 50 * MM - 11;
  for (const l of blocAdresse(locataire, logement)) { ecrire(l, 100 * MM, yd, { taille: 11, couleur: NOIR }); yd -= 14; }

  y = 560;
  ecrire(q.titre, marge, y, { police: gras, taille: 22 });
  page.drawRectangle({ x: marge, y: y - 14, width: 64, height: 3, color: accent });
  y -= 48;
  for (const paragraphe of q.paragraphes) {
    for (const l of couper(paragraphe, normal, 11.5, largeur)) { ecrire(l, marge, y, { taille: 11.5 }); y -= 18; }
    y -= 8;
  }

  // Bandeau de couleur en tête de page : discret, il ne touche ni l'adresse de l'expéditeur ni la fenêtre du destinataire.
  page.drawRectangle({ x: 0, y: 841.89 - 7, width: 595.28, height: 7, color: accent });
  // Le logo du compte, au-dessus du nom de l'expéditeur, sans toucher à la fenêtre du destinataire.
  const logo = await logoDe(pdf, habillage);
  if (logo) { const t = tailleLogo(logo, 140, 26); page.drawImage(logo, { x: marge, y: 802, width: t.largeur, height: t.hauteur }); }

  // Montants : un encadré clair, le total en valeur.
  y -= 10;
  const hauteurLignes = q.lignes.reduce((h, [libelle]) => h + (libelle.startsWith("Total") ? 39 : 26), 0) + 14;
  page.drawSvgPath(`M 8 0 H ${largeur - 8} Q ${largeur} 0 ${largeur} 8 V ${hauteurLignes - 8} Q ${largeur} ${hauteurLignes} ${largeur - 8} ${hauteurLignes} H 8 Q 0 ${hauteurLignes} 0 ${hauteurLignes - 8} V 8 Q 0 0 8 0 Z`,
    { x: marge, y: y + 14 + 2, color: rgb(0.953, 0.973, 0.988) });
  y -= 6;
  for (const [libelle, montant] of q.lignes) {
    const total = libelle.startsWith("Total"), fort = total || libelle === "Reste dû";
    if (total) { page.drawLine({ start: { x: marge + 16, y: y + 21 }, end: { x: marge + largeur - 16, y: y + 21 }, thickness: 1, color: MARINE }); y -= 9; }
    const taille = total ? 14 : 12;
    ecrire(libelle, marge + 16, y, { police: fort ? gras : normal, taille });
    const m = net(montant), police = fort ? gras : normal;
    ecrire(m, marge + largeur - 16 - police.widthOfTextAtSize(m, taille), y, { police, taille, couleur: total ? accent : MARINE });
    y -= total ? 30 : 26;
  }
  y -= 22;
  ecrire(q.mention, marge, y, { taille: 11 });
  // Signature : la place de signer, puis le nom du bailleur.
  const nomBailleur = net(bailleur.nom);
  const xSignature = marge + largeur - Math.max(gras.widthOfTextAtSize(nomBailleur, 11), 120);
  ecrire("Le bailleur", xSignature, y - 30, { taille: 9, couleur: GRIS });
  page.drawLine({ start: { x: xSignature, y: y - 76 }, end: { x: marge + largeur, y: y - 76 }, thickness: 0.6, color: GRIS });
  ecrire(nomBailleur, marge + largeur - gras.widthOfTextAtSize(nomBailleur, 11), y - 90, { police: gras, taille: 11 });

  // Pied de page.
  page.drawLine({ start: { x: marge, y: 44 }, end: { x: marge + largeur, y: 44 }, thickness: 0.5, color: rgb(0.88, 0.9, 0.93) });
  ecrire(`Document établi avec ${NOM_PRODUIT}`, marge, 30, { taille: 8, couleur: GRIS });
  return pdf.save();
}

/** Quittance ou reçu en PDF. */
export const quittanceEnPdf = (q: Quittance, bailleur: { nom: string; adresse: string }, locataire: string, logement: string, habillage?: Habillage) =>
  documentEnPdf({ titre: q.titre, paragraphes: [q.texte], lignes: q.lignes, mention: q.mention }, bailleur, locataire, logement, habillage);
