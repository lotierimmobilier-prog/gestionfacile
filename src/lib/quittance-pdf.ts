import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import type { Quittance } from "./quittance";

/** Contenu d'un document A4 : un titre, des paragraphes, un tableau de montants, une mention finale. */
export type ContenuPdf = { titre: string; paragraphes: string[]; lignes: [string, string][]; mention: string };

const MARINE = rgb(1 / 255, 19 / 255, 49 / 255);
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

/** Document en PDF A4 : bailleur en haut à gauche, destinataire à droite (enveloppe à fenêtre). */
export async function documentEnPdf(q: ContenuPdf, bailleur: { nom: string; adresse: string }, locataire: string, logement: string, couleur?: string | null) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(q.titre); pdf.setLanguage("fr-FR");
  const page = pdf.addPage([595.28, 841.89]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const gras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const accent = couleur && /^#[0-9a-f]{6}$/i.test(couleur)
    ? rgb(parseInt(couleur.slice(1, 3), 16) / 255, parseInt(couleur.slice(3, 5), 16) / 255, parseInt(couleur.slice(5, 7), 16) / 255)
    : rgb(4 / 255, 118 / 255, 192 / 255);
  const marge = 56, largeur = 595.28 - 2 * marge;
  const ecrire = (t: string, x: number, y: number, o: { police?: PDFFont; taille?: number; couleur?: ReturnType<typeof rgb> } = {}) =>
    page.drawText(net(t), { x, y, font: o.police ?? normal, size: o.taille ?? 11, color: o.couleur ?? MARINE });

  let y = 785;
  ecrire(bailleur.nom, marge, y, { police: gras, taille: 12 });
  for (const l of couper(bailleur.adresse, normal, 10.5, 220)) { y -= 15; ecrire(l, marge, y, { taille: 10.5, couleur: GRIS }); }
  let yd = 700;
  ecrire(locataire, 330, yd, { police: gras, taille: 12 });
  for (const l of couper(logement, normal, 10.5, 210)) { yd -= 15; ecrire(l, 330, yd, { taille: 10.5, couleur: GRIS }); }

  y = 600;
  ecrire(q.titre, marge, y, { police: gras, taille: 24 });
  page.drawRectangle({ x: marge, y: y - 14, width: 64, height: 3, color: accent });
  y -= 52;
  for (const paragraphe of q.paragraphes) {
    for (const l of couper(paragraphe, normal, 11.5, largeur)) { ecrire(l, marge, y, { taille: 11.5 }); y -= 18; }
    y -= 8;
  }

  y -= 18;
  for (const [libelle, montant] of q.lignes) {
    const fort = libelle.startsWith("Total") || libelle === "Reste dû";
    if (libelle.startsWith("Total")) { page.drawLine({ start: { x: marge, y: y + 16 }, end: { x: marge + largeur, y: y + 16 }, thickness: 1.2, color: MARINE }); }
    ecrire(libelle, marge, y, { police: fort ? gras : normal, taille: 12 });
    const m = net(montant), police = fort ? gras : normal;
    ecrire(m, marge + largeur - police.widthOfTextAtSize(m, 12), y, { police, taille: 12 });
    y -= 26;
  }
  y -= 14;
  ecrire(q.mention, marge, y, { taille: 11 });
  ecrire(bailleur.nom, marge + largeur - gras.widthOfTextAtSize(net(bailleur.nom), 11), y - 44, { police: gras, taille: 11 });
  return pdf.save();
}

/** Quittance ou reçu en PDF. */
export const quittanceEnPdf = (q: Quittance, bailleur: { nom: string; adresse: string }, locataire: string, logement: string, couleur?: string | null) =>
  documentEnPdf({ titre: q.titre, paragraphes: [q.texte], lignes: q.lignes, mention: q.mention }, bailleur, locataire, logement, couleur);
