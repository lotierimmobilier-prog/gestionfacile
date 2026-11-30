import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { blocAdresse } from "./adresse-postale";
import { couleurDe, logoDe, mentionsDe, signatureDe, tailleLogo, tamponDe, type Habillage } from "./logo-pdf";
import { mentionsLegales, type Marque } from "./marque";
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

/**
 * Document en PDF A4, à la norme de courrier AFNOR : il se plie en trois dans une enveloppe à fenêtre.
 * Un document tient sur UNE page : si le texte est trop long, la mise en page se resserre (taille du texte, interlignes, tableau) par paliers jusqu'à y tenir.
 * Si un très long document ne peut vraiment pas tenir, il s'étend sur plusieurs pages, mais la signature n'est jamais seule sur la dernière : elle reste avec la fin du texte.
 */
export async function documentEnPdf(q: ContenuPdf, bailleur: { nom: string; adresse: string }, locataire: string, logement: string, habillage?: Habillage) {
  const echelles = [1, 0.94, 0.88, 0.82, 0.76, 0.7];
  let dernier: Uint8Array = new Uint8Array();
  for (const e of echelles) {
    const r = await dessiner(q, bailleur, locataire, logement, habillage, e);
    dernier = r.octets;
    if (r.pages === 1) return r.octets;
  }
  return dernier;
}

async function dessiner(q: ContenuPdf, bailleur: { nom: string; adresse: string }, locataire: string, logement: string, habillage: Habillage, e: number) {
  const couleur = couleurDe(habillage);
  const pdf = await PDFDocument.create();
  pdf.setTitle(q.titre); pdf.setLanguage("fr-FR");
  let page = pdf.addPage([595.28, 841.89]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const gras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const accent = couleur && /^#[0-9a-f]{6}$/i.test(couleur)
    ? rgb(parseInt(couleur.slice(1, 3), 16) / 255, parseInt(couleur.slice(3, 5), 16) / 255, parseInt(couleur.slice(5, 7), 16) / 255)
    : rgb(4 / 255, 118 / 255, 192 / 255);
  const bandeau = () => page.drawRectangle({ x: 0, y: 841.89 - 7, width: 595.28, height: 7, color: accent });
  const marge = 20 * MM, largeur = 595.28 - 2 * marge;
  const ecrire = (t: string, x: number, y: number, o: { police?: PDFFont; taille?: number; couleur?: ReturnType<typeof rgb> } = {}) =>
    page.drawText(net(t), { x, y, font: o.police ?? normal, size: o.taille ?? 11, color: o.couleur ?? MARINE });

  // Pied de page de chaque page : les mentions légales de l'agence, puis la mention du logiciel et le numéro de page. Sa hauteur borne le contenu.
  const mentions = net(mentionsDe(habillage, (m) => mentionsLegales(m as Partial<Marque>)));
  const lignesMentions = mentions ? couper(mentions, normal, 7.5, largeur) : [];
  const hautPied = 44 + lignesMentions.length * 9.5;
  const basContenu = hautPied + 14;
  // Place que prennent la mention finale et la signature : le texte ne s'arrête jamais plus bas que cela, la signature reste sur la même page.
  const hauteurFin = (22 + 92) * e;

  // Mise en page de lettre (AFNOR NF Z 11-001) : expéditeur en haut à gauche, destinataire dans la
  // fenêtre d'une enveloppe DL (fenêtre de 100 × 45 mm, à 20 mm du bord droit et 45 mm du haut).
  // Le bloc commence à 100 mm du bord gauche et 50 mm du haut, pour rester lisible si la feuille glisse.
  let y = 785;
  ecrire(bailleur.nom, marge, y, { police: gras, taille: 12 });
  for (const l of couper(bailleur.adresse, normal, 10.5, 190)) { y -= 15; ecrire(l, marge, y, { taille: 10.5, couleur: GRIS }); }
  let yd = 841.89 - 50 * MM - 11;
  for (const l of blocAdresse(locataire, logement)) { ecrire(l, 100 * MM, yd, { taille: 11, couleur: NOIR }); yd -= 14; }

  const nouvellePage = () => { page = pdf.addPage([595.28, 841.89]); bandeau(); y = 790; };
  y = 560;
  ecrire(q.titre, marge, y, { police: gras, taille: 22 });
  page.drawRectangle({ x: marge, y: y - 14, width: 64, height: 3, color: accent });
  y -= 48 * e;
  const taillePar = 11.5 * e, interligne = 18 * e;
  for (const paragraphe of q.paragraphes) {
    for (const l of couper(paragraphe, normal, taillePar, largeur)) { if (y < basContenu + hauteurFin + interligne) nouvellePage(); ecrire(l, marge, y, { taille: taillePar }); y -= interligne; }
    y -= 8 * e;
  }

  // Bandeau de couleur en tête de page : discret, il ne touche ni l'adresse de l'expéditeur ni la fenêtre du destinataire.
  bandeau();
  // Le logo du compte, au-dessus du nom de l'expéditeur, sans toucher à la fenêtre du destinataire.
  const logo = await logoDe(pdf, habillage);
  if (logo) { const t = tailleLogo(logo, 140, 26); page.drawImage(logo, { x: marge, y: 802, width: t.largeur, height: t.hauteur }); }

  // Montants : un encadré clair, le total en valeur. Un tableau de lignes longues (planning, détail) se présente autrement : date ou libellé à gauche,
  // texte à droite sur plusieurs lignes, et le document passe à la page suivante au besoin.
  const brefs = q.lignes.every(([l, v]) => l.length <= 38 && v.length <= 24);
  if (brefs) {
    y -= 10 * e;
    const hauteurLignes = q.lignes.reduce((h, [libelle]) => h + (libelle.startsWith("Total") ? 39 : 26) * e, 0) + 14 * e;
    if (y - hauteurLignes < basContenu + hauteurFin) nouvellePage();
    page.drawSvgPath(`M 8 0 H ${largeur - 8} Q ${largeur} 0 ${largeur} 8 V ${hauteurLignes - 8} Q ${largeur} ${hauteurLignes} ${largeur - 8} ${hauteurLignes} H 8 Q 0 ${hauteurLignes} 0 ${hauteurLignes - 8} V 8 Q 0 0 8 0 Z`,
      { x: marge, y: y + 14 * e + 2, color: rgb(0.953, 0.973, 0.988) });
    y -= 6 * e;
    for (const [libelle, montant] of q.lignes) {
      const total = libelle.startsWith("Total"), fort = total || libelle === "Reste dû";
      if (total) { page.drawLine({ start: { x: marge + 16, y: y + 21 * e }, end: { x: marge + largeur - 16, y: y + 21 * e }, thickness: 1, color: MARINE }); y -= 9 * e; }
      const taille = (total ? 14 : 12) * e;
      ecrire(libelle, marge + 16, y, { police: fort ? gras : normal, taille });
      const m = net(montant), police = fort ? gras : normal;
      ecrire(m, marge + largeur - 16 - police.widthOfTextAtSize(m, taille), y, { police, taille, couleur: total ? accent : MARINE });
      y -= (total ? 30 : 26) * e;
    }
  } else {
    const colG = 118, xV = marge + 16 + colG + 14, largV = largeur - 32 - colG - 14, tailleLigne = 11 * e, pas = 14 * e;
    q.lignes.forEach(([libelle, valeur], i) => {
      const lg = couper(net(libelle), gras, tailleLigne, colG), lv = couper(net(valeur), normal, tailleLigne, largV);
      const h = Math.max(lg.length, lv.length) * pas + 16 * e;
      // La dernière ligne reste avec la mention et la signature : elles ne se retrouvent jamais seules sur une page.
      if (y - h < basContenu + (i === q.lignes.length - 1 ? hauteurFin : 0)) nouvellePage();
      page.drawLine({ start: { x: marge, y: y + 12 * e }, end: { x: marge + largeur, y: y + 12 * e }, thickness: 0.5, color: rgb(0.88, 0.9, 0.93) });
      lg.forEach((t, k) => ecrire(t, marge + 16, y - k * pas, { police: gras, taille: tailleLigne }));
      lv.forEach((t, k) => ecrire(t, xV, y - k * pas, { taille: tailleLigne }));
      y -= h;
    });
  }
  y -= 22 * e;
  if (y < basContenu + 92 * e) nouvellePage();
  ecrire(q.mention, marge, y, { taille: 11 * e });
  // Signature : la place de signer, puis le nom du bailleur. Toujours sur la page du texte qui précède.
  const nomBailleur = net(bailleur.nom);
  const xSignature = marge + largeur - Math.max(gras.widthOfTextAtSize(nomBailleur, 11), 120);
  ecrire("Le bailleur", xSignature, y - 30 * e, { taille: 9, couleur: GRIS });
  // Signature et tampon de l'agence (offre Pro Agence) : la signature au-dessus du trait, le tampon à sa gauche, sans toucher au texte.
  const signature = await signatureDe(pdf, habillage), tampon = await tamponDe(pdf, habillage);
  if (signature) { const t = tailleLogo(signature, marge + largeur - xSignature, 44 * e); page.drawImage(signature, { x: xSignature, y: y - 74 * e, width: t.largeur, height: t.hauteur }); }
  if (tampon) { const t = tailleLogo(tampon, 80 * e, 80 * e); page.drawImage(tampon, { x: Math.max(marge, xSignature - t.largeur - 12), y: y - 84 * e, width: t.largeur, height: t.hauteur }); }
  page.drawLine({ start: { x: xSignature, y: y - 76 * e }, end: { x: marge + largeur, y: y - 76 * e }, thickness: 0.6, color: GRIS });
  ecrire(nomBailleur, marge + largeur - gras.widthOfTextAtSize(nomBailleur, 11), y - 90 * e, { police: gras, taille: 11 });

  const pages = pdf.getPages();
  pages.forEach((pg, i) => {
    pg.drawLine({ start: { x: marge, y: hautPied }, end: { x: marge + largeur, y: hautPied }, thickness: 0.5, color: rgb(0.88, 0.9, 0.93) });
    lignesMentions.forEach((t, k) => pg.drawText(t, { x: marge, y: hautPied - 11 - k * 9.5, size: 7.5, font: normal, color: GRIS }));
    pg.drawText(net(`Document établi avec ${NOM_PRODUIT}`), { x: marge, y: 24, size: 8, font: normal, color: GRIS });
    if (pages.length > 1) { const t = `Page ${i + 1} sur ${pages.length}`; pg.drawText(t, { x: marge + largeur - normal.widthOfTextAtSize(t, 8), y: 24, size: 8, font: normal, color: GRIS }); }
  });
  return { octets: await pdf.save(), pages: pages.length };
}

/** Quittance ou reçu en PDF. */
export const quittanceEnPdf = (q: Quittance, bailleur: { nom: string; adresse: string }, locataire: string, logement: string, habillage?: Habillage) =>
  documentEnPdf({ titre: q.titre, paragraphes: [q.texte], lignes: q.lignes, mention: q.mention }, bailleur, locataire, logement, habillage);
