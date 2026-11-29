// Récapitulatif annuel d'un compte : ce que les logements ont rapporté et coûté, et de quoi préparer la déclaration de revenus.
// Les chiffres viennent du même bilan que l'écran « Rapports » : le PDF et l'écran ne peuvent pas se contredire.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { euros } from "./argent";
import { calculerFoncier, calculerMeuble, libelleCategorie, totauxDepenses, type Bilan, type Foncier, type Meuble, type ParametreFiscal } from "./fiscal";

export type LigneLogement = { designation: string; meuble: boolean; loyersCents: number; chargesCents: number; recuperablesCents: number; proprietaireCents: number };
export type Recapitulatif = {
  annee: number; bailleur: { nom: string; adresse: string };
  loyersCents: number; chargesCents: number; depensesCents: number;
  logements: LigneLogement[]; sansLogement: { libelle: string; cents: number }[];
  foncier: Foncier | null; meuble: Meuble | null;
};

/** Rassemble les chiffres de l'année. Pur : aucun accès à la base, testable. */
export function composerRecapitulatif(bilan: Bilan, parametres: ParametreFiscal[], bailleur: { nom: string; adresse: string }): Recapitulatif {
  const logements = bilan.lots.map((l) => {
    const d = totauxDepenses(l.depenses);
    return { designation: l.designation, meuble: l.meuble, loyersCents: l.loyers_cents, chargesCents: l.charges_cents, recuperablesCents: d.recuperable, proprietaireCents: d.proprietaire };
  });
  const sansLogement = Object.entries(bilan.depenses_sans_logement).map(([code, cents]) => ({ libelle: libelleCategorie(code), cents }));
  return {
    annee: bilan.annee, bailleur, logements, sansLogement,
    loyersCents: logements.reduce((s, l) => s + l.loyersCents, 0),
    chargesCents: logements.reduce((s, l) => s + l.chargesCents, 0),
    depensesCents: bilan.lots.reduce((s, l) => s + totauxDepenses(l.depenses).total, 0) + sansLogement.reduce((s, x) => s + x.cents, 0),
    foncier: calculerFoncier(bilan, parametres), meuble: calculerMeuble(bilan, parametres),
  };
}

const MARINE = rgb(1 / 255, 19 / 255, 49 / 255), GRIS = rgb(85 / 255, 98 / 255, 116 / 255), FILET = rgb(0.85, 0.88, 0.92);
const LARGEUR = 595.28, HAUTEUR = 841.89, MARGE = 56, UTILE = LARGEUR - 2 * MARGE;
// La police standard ne connaît ni l'espace fine ni le signe moins typographique.
const net = (t: string) => t.replace(/[  ]/g, " ").replace(/−/g, "-");

/** Le récapitulatif en PDF A4, sur autant de pages que nécessaire. */
export async function recapitulatifEnPdf(r: Recapitulatif, couleur?: string | null): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Récapitulatif ${r.annee}`); pdf.setLanguage("fr-FR");
  const normal = await pdf.embedFont(StandardFonts.Helvetica), gras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const accent = couleur && /^#[0-9a-f]{6}$/i.test(couleur) ? rgb(parseInt(couleur.slice(1, 3), 16) / 255, parseInt(couleur.slice(3, 5), 16) / 255, parseInt(couleur.slice(5, 7), 16) / 255) : rgb(4 / 255, 118 / 255, 192 / 255);

  let page: PDFPage, y = 0;
  const nouvellePage = () => { page = pdf.addPage([LARGEUR, HAUTEUR]); y = HAUTEUR - MARGE; };
  const place = (hauteur: number) => { if (y - hauteur < MARGE + 30) nouvellePage(); };
  const texte = (t: string, x: number, o: { police?: PDFFont; taille?: number; couleur?: ReturnType<typeof rgb> } = {}) =>
    page.drawText(net(t), { x, y, font: o.police ?? normal, size: o.taille ?? 10.5, color: o.couleur ?? MARINE });
  const droite = (t: string, xDroit: number, o: { police?: PDFFont; taille?: number } = {}) => {
    const police = o.police ?? normal, taille = o.taille ?? 10.5;
    texte(t, xDroit - police.widthOfTextAtSize(net(t), taille), o);
  };
  const coupe = (t: string, police: PDFFont, taille: number, largeur: number) => {
    const lignes: string[] = []; let courante = "";
    for (const mot of net(t).split(/\s+/)) {
      const essai = courante ? `${courante} ${mot}` : mot;
      if (police.widthOfTextAtSize(essai, taille) > largeur && courante) { lignes.push(courante); courante = mot; } else courante = essai;
    }
    if (courante) lignes.push(courante);
    return lignes;
  };
  const paragraphe = (t: string, o: { taille?: number; couleur?: ReturnType<typeof rgb> } = {}) => {
    for (const l of coupe(t, normal, o.taille ?? 10.5, UTILE)) { place(16); texte(l, MARGE, o); y -= 15; }
  };
  const titre = (t: string) => { place(60); y -= 10; texte(t, MARGE, { police: gras, taille: 14 }); page.drawRectangle({ x: MARGE, y: y - 7, width: 40, height: 2.5, color: accent }); y -= 28; };
  const trait = () => page.drawLine({ start: { x: MARGE, y: y + 11 }, end: { x: MARGE + UTILE, y: y + 11 }, thickness: 0.6, color: FILET });

  nouvellePage();
  texte(r.bailleur.nom, MARGE, { police: gras, taille: 12 }); y -= 15;
  for (const l of coupe(r.bailleur.adresse, normal, 10, 240)) { texte(l, MARGE, { taille: 10, couleur: GRIS }); y -= 13; }
  y -= 24;
  texte(`Récapitulatif de l'année ${r.annee}`, MARGE, { police: gras, taille: 22 }); y -= 30;
  paragraphe("Ce que vos logements ont rapporté et coûté, et de quoi préparer votre déclaration de revenus. Sont comptés les paiements reçus et les dépenses payées dans l'année.", { couleur: GRIS });

  titre("En un coup d'œil");
  for (const [libelle, cents] of [["Loyers encaissés", r.loyersCents], ["Charges reçues des locataires", r.chargesCents], ["Dépenses payées", r.depensesCents]] as [string, number][]) {
    place(20); texte(libelle, MARGE); droite(euros(cents), MARGE + UTILE, { police: gras }); y -= 20; trait();
  }

  titre("Par logement");
  if (r.logements.length === 0) paragraphe("Aucun loyer encaissé en " + r.annee + ".");
  else {
    const colonnes = [MARGE + UTILE - 3 * 92, MARGE + UTILE - 2 * 92, MARGE + UTILE - 92, MARGE + UTILE];
    place(30);
    texte("Logement", MARGE, { police: gras, taille: 9.5, couleur: GRIS });
    ["Loyers", "Charges reçues", "Récupérables", "À votre charge"].forEach((t, i) => droite(t, colonnes[i], { police: gras, taille: 9.5 }));
    y -= 20;
    for (const l of r.logements) {
      const nom = coupe(l.designation + (l.meuble ? " (meublé)" : ""), normal, 10.5, colonnes[0] - 110 - MARGE);
      place(15 * nom.length + 6);
      const haut = y;
      nom.forEach((n, i) => { y = haut - 15 * i; texte(n, MARGE); });
      y = haut;
      [l.loyersCents, l.chargesCents, l.recuperablesCents, l.proprietaireCents].forEach((c, i) => droite(euros(c), colonnes[i]));
      y = haut - 15 * nom.length - 4; trait(); y -= 2;
    }
    if (r.sansLogement.length) { y -= 6; paragraphe(`Dépenses sans logement précisé : ${r.sansLogement.map((x) => `${x.libelle.toLowerCase()} ${euros(x.cents)}`).join(", ")}. Elles n'entrent pas dans les calculs ci-dessous.`, { couleur: GRIS, taille: 9.5 }); }
  }

  const f = r.foncier;
  if (f) {
    titre("Location nue : revenus fonciers");
    paragraphe(`Loyers hors charges encaissés en ${r.annee} : ${euros(f.recettesCents)}, pour ${f.nbLocaux} logement${f.nbLocaux > 1 ? "s" : ""}.`);
    y -= 4;
    if (f.micro.possible) paragraphe(`Micro-foncier : abattement forfaitaire de ${f.micro.abattementPct} %, sans justificatif. Loyers à reporter sur la déclaration 2042, case 4BE. Revenu imposable : ${euros(f.micro.imposableCents)}.`);
    else paragraphe(`Micro-foncier non ouvert : vos loyers dépassent ${euros(f.micro.plafondCents)} sur l'année. Le régime réel s'applique.`);
    y -= 4;
    paragraphe("Régime réel (déclaration 2044) :", { couleur: GRIS });
    const droiteX = MARGE + UTILE;
    place(20); texte("211", MARGE, { couleur: GRIS }); texte("Loyers bruts encaissés", MARGE + 34); droite(euros(f.recettesCents), droiteX); y -= 17;
    for (const l of f.reel.lignes) { place(20); texte(l.ligne, MARGE, { couleur: GRIS }); texte(coupe(l.libelle, normal, 10.5, UTILE - 120)[0], MARGE + 34); droite(euros(-l.cents), droiteX); y -= 17; }
    place(24); trait(); y -= 6; texte(f.reel.resultatCents < 0 ? "Déficit foncier" : "Revenu imposable", MARGE + 34, { police: gras }); droite(euros(f.reel.resultatCents), droiteX, { police: gras }); y -= 20;
    paragraphe(`À titre indicatif, le régime qui donne le revenu imposable le plus bas est le ${f.plusFavorable === "micro" ? "micro-foncier" : "régime réel"}.`, { couleur: GRIS, taille: 9.5 });
  }

  const m = r.meuble;
  if (m) {
    titre("Location meublée");
    paragraphe(`Recettes encaissées en ${r.annee}, charges comprises : ${euros(m.recettesCents)}.`);
    paragraphe(m.micro.possible ? `Micro-BIC, abattement de ${m.micro.abattementPct} % : revenu imposable de ${euros(m.micro.imposableCents)}.` : `Le micro-BIC n'est pas ouvert : vos recettes dépassent ${euros(m.micro.plafondCents)}.`);
    paragraphe(`Au régime réel, vos ${euros(m.chargesCents)} de dépenses se déduisent, ainsi que l'amortissement du logement et des meubles : ce calcul demande une comptabilité, à confier à un expert-comptable.`, { couleur: GRIS, taille: 9.5 });
  }

  y -= 14;
  paragraphe("Ces chiffres préparent votre déclaration ; ils ne remplacent pas un conseil fiscal. Vérifiez les seuils et les numéros de ligne sur les formulaires de l'année, et le choix du régime avec votre conseiller.", { couleur: GRIS, taille: 9 });

  const pages = pdf.getPages();
  pages.forEach((p, i) => p.drawText(net(`${r.bailleur.nom}, récapitulatif ${r.annee}, page ${i + 1} sur ${pages.length}`), { x: MARGE, y: 28, font: normal, size: 8.5, color: GRIS }));
  return pdf.save();
}
