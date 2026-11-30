// Récapitulatif annuel d'un compte : ce que les logements ont rapporté et coûté, et de quoi préparer la déclaration de revenus.
// Les chiffres viennent du même bilan que l'écran « Rapports » : le PDF et l'écran ne peuvent pas se contredire.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { BRUME, FOND_LIGNE, FOND_PALE, FORET, TEXTE_SUR_ACCENT, TRAIT, accentDe } from "./pdf-charte";
import { euros } from "./argent";
import { dateLongue } from "./dates";
import { couleurDe, logoDe, tailleLogo, type Habillage } from "./logo-pdf";
import { calculerFoncier, calculerMeuble, libelleCategorie, totauxDepenses, type Bilan, type CreditsAnnee, type Foncier, type Meuble, type ParametreFiscal } from "./fiscal";

export type LigneLogement = { designation: string; meuble: boolean; loyersCents: number; chargesCents: number; recuperablesCents: number; proprietaireCents: number };
export type Recapitulatif = {
  annee: number; bailleur: { nom: string; adresse: string };
  loyersCents: number; chargesCents: number; depensesCents: number;
  logements: LigneLogement[]; sansLogement: { libelle: string; cents: number }[];
  /** Dépenses saisies pour « Tous », réparties entre les logements en gestion (déjà comprises dans la colonne « à votre charge » et le total). */
  repartiesCents: number;
  foncier: Foncier | null; meuble: Meuble | null;
  /** Compte agence : le récapitulatif est celui d'un seul propriétaire (le « bailleur » ci-dessus), pour son mandat. */
  mandat?: { numero: number; agence: string; honorairesHtCents: number; tvaCents: number; nbCrg: number; aReaffecter: number };
};

/** Rassemble les chiffres de l'année. Pur : aucun accès à la base, testable. */
export function composerRecapitulatif(bilan: Bilan, parametres: ParametreFiscal[], bailleur: { nom: string; adresse: string }, credits: CreditsAnnee = {}): Recapitulatif {
  const logements = bilan.lots.map((l) => {
    const d = totauxDepenses(l.depenses);
    return { designation: l.designation, meuble: l.meuble, loyersCents: l.loyers_cents, chargesCents: l.charges_cents, recuperablesCents: d.recuperable, proprietaireCents: d.proprietaire };
  });
  const sansLogement = Object.entries(bilan.depenses_sans_logement).map(([code, cents]) => ({ libelle: libelleCategorie(code), cents }));
  return {
    annee: bilan.annee, bailleur, logements, sansLogement, repartiesCents: bilan.lots.reduce((s, l) => s + (l.reparties_cents ?? 0), 0),
    loyersCents: logements.reduce((s, l) => s + l.loyersCents, 0),
    chargesCents: logements.reduce((s, l) => s + l.chargesCents, 0),
    depensesCents: bilan.lots.reduce((s, l) => s + totauxDepenses(l.depenses).total, 0) + sansLogement.reduce((s, x) => s + x.cents, 0),
    foncier: calculerFoncier(bilan, parametres, credits), meuble: calculerMeuble(bilan, parametres, credits),
  };
}

const MARINE = FORET, GRIS = BRUME, FILET = TRAIT, LAVE = FOND_PALE, BLANC = rgb(1, 1, 1); // MARINE : nom d'origine, désormais le vert forêt
const VERT = rgb(0.13, 0.5, 0.3);
const LARGEUR = 595.28, HAUTEUR = 841.89, MARGE = 48, UTILE = LARGEUR - 2 * MARGE;
// La police standard ne connaît ni l'espace fine ni le signe moins typographique.
const net = (t: string) => t.replace(/[\u00a0\u202f]/g, " ").replace(/\u2212/g, "-");

/** Rectangle aux coins arrondis (pdf-lib n'en dessine pas seul). Origine en bas à gauche, comme le reste. */
function rectangleRond(page: PDFPage, x: number, y: number, l: number, h: number, r: number, o: { fond?: ReturnType<typeof rgb>; trait?: ReturnType<typeof rgb> }) {
  const chemin = `M ${r} 0 H ${l - r} Q ${l} 0 ${l} ${r} V ${h - r} Q ${l} ${h} ${l - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
  page.drawSvgPath(chemin, { x, y: y + h, color: o.fond, borderColor: o.trait, borderWidth: o.trait ? 0.8 : 0 });
}

/** Le récapitulatif en PDF A4, sur autant de pages que nécessaire. */
export async function recapitulatifEnPdf(r: Recapitulatif, habillage?: Habillage, faitLe?: string): Promise<Uint8Array> {
  const couleur = couleurDe(habillage);
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Récapitulatif ${r.annee}`); pdf.setLanguage("fr-FR");
  const normal = await pdf.embedFont(StandardFonts.Helvetica), gras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const accent = accentDe(couleur);

  let page!: PDFPage, y = 0;
  // Le bas de page est réservé : le pied et la mention finale ne sont jamais recouverts.
  const BAS = 92;
  const nouvellePage = () => { page = pdf.addPage([LARGEUR, HAUTEUR]); y = HAUTEUR - MARGE; };
  const place = (hauteur: number) => { if (y - hauteur < BAS) { nouvellePage(); y -= 4; } };
  const texte = (t: string, x: number, o: { police?: PDFFont; taille?: number; couleur?: ReturnType<typeof rgb>; y?: number } = {}) =>
    page.drawText(net(t), { x, y: o.y ?? y, font: o.police ?? normal, size: o.taille ?? 10.5, color: o.couleur ?? MARINE });
  const largeurDe = (t: string, police: PDFFont, taille: number) => police.widthOfTextAtSize(net(t), taille);
  const droite = (t: string, xDroit: number, o: { police?: PDFFont; taille?: number; couleur?: ReturnType<typeof rgb>; y?: number } = {}) =>
    texte(t, xDroit - largeurDe(t, o.police ?? normal, o.taille ?? 10.5), o);
  const coupe = (t: string, police: PDFFont, taille: number, largeur: number) => {
    const lignes: string[] = []; let courante = "";
    for (const mot of net(t).split(/\s+/)) {
      const essai = courante ? `${courante} ${mot}` : mot;
      if (police.widthOfTextAtSize(essai, taille) > largeur && courante) { lignes.push(courante); courante = mot; } else courante = essai;
    }
    if (courante) lignes.push(courante);
    return lignes;
  };
  const paragraphe = (t: string, o: { taille?: number; couleur?: ReturnType<typeof rgb>; x?: number; largeur?: number } = {}) => {
    for (const l of coupe(t, normal, o.taille ?? 10.5, o.largeur ?? UTILE)) { place(16); texte(l, o.x ?? MARGE, o); y -= (o.taille ?? 10.5) + 5; }
  };
  const titre = (t: string) => {
    place(70); y -= 14;
    page.drawRectangle({ x: MARGE, y: y - 3, width: 4, height: 17, color: accent });
    texte(t, MARGE + 12, { police: gras, taille: 14 }); y -= 26;
  };

  // --- Bandeau d'en-tête ---------------------------------------------------------------------------------------------------------
  nouvellePage();
  // Avec un logo, le bandeau est plus haut : le logo repose sur une pastille blanche (il est dessiné pour un fond clair), le nom dessous.
  const logo = await logoDe(pdf, habillage);
  const bande = logo ? 138 : 112;
  page.drawRectangle({ x: 0, y: HAUTEUR - bande, width: LARGEUR, height: bande, color: MARINE });
  page.drawRectangle({ x: 0, y: HAUTEUR - bande - 4, width: LARGEUR, height: 4, color: accent });
  texte(r.mandat ? `RÉCAPITULATIF ANNUEL, MANDAT N° ${r.mandat.numero}` : "RÉCAPITULATIF ANNUEL", MARGE, { police: gras, taille: 9.5, couleur: TEXTE_SUR_ACCENT, y: HAUTEUR - 44 });
  texte(String(r.annee), MARGE, { police: gras, taille: 38, couleur: BLANC, y: HAUTEUR - 84 });
  let hautNom = HAUTEUR - 50;
  if (logo) {
    const t = tailleLogo(logo, 150, 36);
    const l = t.largeur + 20, h = t.hauteur + 16, x = LARGEUR - MARGE - l, yb = HAUTEUR - 22 - h;
    rectangleRond(page, x, yb, l, h, 8, { fond: BLANC });
    page.drawImage(logo, { x: x + 10, y: yb + 8, width: t.largeur, height: t.hauteur });
    hautNom = yb - 20;
  }
  const nom = coupe(r.bailleur.nom, gras, 12, 250);
  nom.forEach((n, i) => droite(n, LARGEUR - MARGE, { police: gras, taille: 12, couleur: BLANC, y: hautNom - 15 * i }));
  coupe(r.bailleur.adresse, normal, 9.5, 250).forEach((l, i) => droite(l, LARGEUR - MARGE, { taille: 9.5, couleur: TEXTE_SUR_ACCENT, y: hautNom - 15 * nom.length - 13 * i }));
  y = HAUTEUR - bande - 30;
  paragraphe(r.mandat
    ? `Ce que les logements de ${r.bailleur.nom} ont rapporté et coûté dans l'année, géré par ${r.mandat.agence} (mandat n° ${r.mandat.numero}), et de quoi préparer sa déclaration de revenus. Sont comptés les paiements reçus et les dépenses payées en ${r.annee}. Ce récapitulatif ne contient que ses logements.`
    : "Ce que vos logements ont rapporté et coûté dans l'année, et de quoi préparer votre déclaration de revenus. Sont comptés les paiements reçus et les dépenses payées en " + r.annee + ".", { couleur: GRIS });

  // --- Trois chiffres -------------------------------------------------------------------------------------------------------------
  y -= 8;
  const cartes: [string, number, ReturnType<typeof rgb>][] = [["Loyers encaissés", r.loyersCents, MARINE], ["Charges reçues des locataires", r.chargesCents, MARINE], ["Dépenses payées", r.depensesCents, MARINE]];
  const largeurCarte = (UTILE - 2 * 12) / 3, hauteurCarte = 62;
  place(hauteurCarte + 10);
  cartes.forEach(([libelle, cents, c], i) => {
    const x = MARGE + i * (largeurCarte + 12);
    rectangleRond(page, x, y - hauteurCarte, largeurCarte, hauteurCarte, 8, { fond: LAVE });
    page.drawRectangle({ x, y: y - hauteurCarte + 10, width: 3, height: hauteurCarte - 20, color: accent });
    coupe(libelle, normal, 9, largeurCarte - 28).forEach((l, k) => texte(l, x + 14, { taille: 9, couleur: GRIS, y: y - 18 - 11 * k }));
    texte(euros(cents), x + 14, { police: gras, taille: 15, couleur: c, y: y - 50 });
  });
  y -= hauteurCarte + 8;

  // --- Par logement ---------------------------------------------------------------------------------------------------------------
  titre("Par logement");
  if (r.logements.length === 0) paragraphe("Aucun loyer encaissé en " + r.annee + ".");
  else {
    const col = [MARGE + UTILE - 3 * 84, MARGE + UTILE - 2 * 84, MARGE + UTILE - 84, MARGE + UTILE];
    const entete = () => {
      place(40);
      page.drawRectangle({ x: MARGE, y: y - 7, width: UTILE, height: 22, color: LAVE });
      texte("Logement", MARGE + 8, { police: gras, taille: 9, couleur: GRIS });
      ["Loyers", "Charges reçues", "Récupérables", "À votre charge"].forEach((t, i) => droite(t, col[i] - 4, { police: gras, taille: 9, couleur: GRIS }));
      y -= 26;
    };
    entete();
    r.logements.forEach((l, k) => {
      const lignes = coupe(l.designation, normal, 10.5, col[0] - MARGE - 8 - 86 - (l.meuble ? 46 : 0));
      const hauteur = 10 + 13 * lignes.length;
      if (y - hauteur < BAS) { nouvellePage(); y -= 4; entete(); }
      if (k % 2 === 1) page.drawRectangle({ x: MARGE, y: y - hauteur + 12, width: UTILE, height: hauteur, color: FOND_LIGNE });
      lignes.forEach((n, i) => texte(n, MARGE + 8, { y: y - 13 * i }));
      if (l.meuble) { const w = largeurDe(lignes[lignes.length - 1], normal, 10.5); rectangleRond(page, MARGE + 8 + w + 8, y - 13 * (lignes.length - 1) - 2, 38, 13, 6, { fond: LAVE, trait: FILET }); texte("meublé", MARGE + 8 + w + 14, { taille: 8, couleur: GRIS, y: y - 13 * (lignes.length - 1) + 1 }); }
      [l.loyersCents, l.chargesCents, l.recuperablesCents, l.proprietaireCents].forEach((c, i) => droite(euros(c), col[i] - 4, { y }));
      y -= hauteur;
    });
    // Total
    place(30);
    page.drawLine({ start: { x: MARGE, y: y + 9 }, end: { x: MARGE + UTILE, y: y + 9 }, thickness: 1.2, color: MARINE });
    y -= 6;
    texte("Total", MARGE + 8, { police: gras });
    const somme = (f: (l: LigneLogement) => number) => r.logements.reduce((t, l) => t + f(l), 0);
    [somme((l) => l.loyersCents), somme((l) => l.chargesCents), somme((l) => l.recuperablesCents), somme((l) => l.proprietaireCents)].forEach((c, i) => droite(euros(c), col[i] - 4, { police: gras }));
    y -= 22;
    if (r.repartiesCents > 0) paragraphe(r.mandat
      ? `Dont ${euros(r.repartiesCents)} de dépenses rattachées à ce mandat ou à un immeuble de ce seul propriétaire, réparties entre ses logements (à parts égales, ou au prorata du prix d'achat ou de la surface quand ils sont renseignés).`
      : `Dont ${euros(r.repartiesCents)} de dépenses saisies pour « Tous », réparties entre vos logements en gestion (à parts égales, ou au prorata du prix d'achat ou de la surface quand ils sont renseignés).`, { couleur: GRIS, taille: 9 });
    if (r.sansLogement.length) paragraphe(r.mandat
      ? `Dépenses du mandat qu'aucun logement en gestion ne peut recevoir : ${r.sansLogement.map((x) => `${x.libelle.toLowerCase()} ${euros(x.cents)}`).join(", ")}. Elles figurent dans le compte rendu de gestion, mais pas dans les calculs ci-dessous.`
      : `Dépenses sans logement précisé : ${r.sansLogement.map((x) => `${x.libelle.toLowerCase()} ${euros(x.cents)}`).join(", ")}. Aucun logement en gestion ne peut les recevoir : elles n'entrent pas dans les calculs ci-dessous.`, { couleur: GRIS, taille: 9 });
  }

  // --- Location nue ---------------------------------------------------------------------------------------------------------------
  const f = r.foncier;
  if (f) {
    titre("Location nue : revenus fonciers");
    paragraphe(`Loyers hors charges encaissés en ${r.annee} : ${euros(f.recettesCents)}, pour ${f.nbLocaux} logement${f.nbLocaux > 1 ? "s" : ""}.`);
    y -= 4;
    // Deux encadrés côte à côte : micro-foncier, régime réel.
    const meilleur = (x: "micro" | "reel") => f.plusFavorable === x && f.micro.possible;
    const micro = f.micro.possible
      ? [`Abattement forfaitaire de ${f.micro.abattementPct} %, sans justificatif. Loyers à reporter sur la déclaration 2042, case 4BE.`, `Revenu imposable : ${euros(f.micro.imposableCents)}`]
      : [`Non ouvert : vos loyers dépassent ${euros(f.micro.plafondCents)} sur l'année.`, "Le régime réel s'applique."];
    const demi = (UTILE - 14) / 2;
    const lignesMicro = micro[0] ? coupe(micro[0], normal, 9.5, demi - 24) : [];
    // Régime réel : chaque libellé peut tenir sur plusieurs lignes ; la hauteur de l'encadré en tient compte.
    const largeurLibelle = demi - 12 - 34 - 70;
    const reel = [{ code: "211", lignes: coupe("Loyers bruts encaissés", normal, 9, largeurLibelle), cents: f.recettesCents },
      ...f.reel.lignes.map((l) => ({ code: l.ligne, lignes: coupe(l.libelle, normal, 9, largeurLibelle), cents: -l.cents }))];
    const hauteurReel = 40 + reel.reduce((t, l) => t + 11 * l.lignes.length + 3, 0) + 8 + 18;
    const hauteurEncadre = Math.max(40 + 12 * lignesMicro.length + 30, hauteurReel);
    place(hauteurEncadre + 10);
    const haut = y;
    for (const [i, nomEncadre] of (["Micro-foncier", "Régime réel"] as const).entries()) {
      const x = MARGE + i * (demi + 14);
      const est = (i === 0 ? meilleur("micro") : meilleur("reel"));
      rectangleRond(page, x, haut - hauteurEncadre, demi, hauteurEncadre, 8, { fond: est ? rgb(0.93, 0.98, 0.95) : undefined, trait: est ? VERT : FILET });
      texte(nomEncadre, x + 12, { police: gras, taille: 11.5, y: haut - 20 });
      if (est) { const w = 118; rectangleRond(page, x + demi - w - 10, haut - 25, w, 15, 7, { fond: VERT }); texte("Revenu imposable le plus bas", x + demi - w - 4, { police: gras, taille: 7, couleur: BLANC, y: haut - 20 }); }
      if (i === 0) {
        lignesMicro.forEach((l, k) => texte(l, x + 12, { taille: 9.5, couleur: GRIS, y: haut - 40 - 12 * k }));
        texte(micro[1], x + 12, { police: gras, y: haut - 40 - 12 * lignesMicro.length - 16 });
      } else {
        let yy = haut - 40;
        for (const l of reel) {
          texte(l.code, x + 12, { taille: 9, couleur: GRIS, y: yy });
          l.lignes.forEach((t, k) => texte(t, x + 34, { taille: 9, y: yy - 11 * k }));
          droite(euros(l.cents), x + demi - 12, { taille: 9, y: yy });
          yy -= 11 * l.lignes.length + 3;
        }
        page.drawLine({ start: { x: x + 12, y: yy + 9 }, end: { x: x + demi - 12, y: yy + 9 }, thickness: 0.6, color: FILET }); yy -= 4;
        texte(f.reel.resultatCents < 0 ? "Déficit foncier" : "Revenu imposable", x + 34, { taille: 9.5, police: gras, y: yy });
        droite(euros(f.reel.resultatCents), x + demi - 12, { taille: 9.5, police: gras, y: yy });
      }
    }
    y = haut - hauteurEncadre - 12;
  }

  // --- Location meublée -----------------------------------------------------------------------------------------------------------
  const m = r.meuble;
  if (m) {
    titre("Location meublée");
    paragraphe(`Recettes encaissées en ${r.annee}, charges comprises : ${euros(m.recettesCents)}.`);
    paragraphe(m.micro.possible ? `Micro-BIC, abattement de ${m.micro.abattementPct} % : revenu imposable de ${euros(m.micro.imposableCents)}.` : `Le micro-BIC n'est pas ouvert : vos recettes dépassent ${euros(m.micro.plafondCents)}.`);
    paragraphe(`Au régime réel, vos ${euros(m.chargesCents)} de dépenses se déduisent, ainsi que l'amortissement du logement et des meubles : ce calcul demande une comptabilité, à confier à un expert-comptable.`, { couleur: GRIS, taille: 9 });
  }

  // --- Compte agence : honoraires facturés au propriétaire ------------------------------------------------------------------------------
  if (r.mandat) {
    titre("Honoraires de gestion");
    paragraphe(r.mandat.nbCrg === 0
      ? `Aucun compte rendu de gestion validé en ${r.annee} : aucun honoraire n'est encore facturé pour cette année.`
      : `Facturés par ${r.mandat.agence} en ${r.annee}, d'après ${r.mandat.nbCrg} compte${r.mandat.nbCrg > 1 ? "s" : ""} rendu${r.mandat.nbCrg > 1 ? "s" : ""} de gestion validé${r.mandat.nbCrg > 1 ? "s" : ""} : ${euros(r.mandat.honorairesHtCents)} hors taxes, TVA ${euros(r.mandat.tvaCents)}, soit ${euros(r.mandat.honorairesHtCents + r.mandat.tvaCents)} TTC.`);
    paragraphe("Ces honoraires ne sont pas retranchés des chiffres ci-dessus : leur traitement dans la déclaration du propriétaire est à voir avec son conseiller.", { couleur: GRIS, taille: 9 });
    if (r.mandat.aReaffecter > 0) paragraphe(`${r.mandat.aReaffecter} dépense${r.mandat.aReaffecter > 1 ? "s" : ""} de l'agence ${r.mandat.aReaffecter > 1 ? "restent" : "reste"} à réaffecter à un propriétaire : ${r.mandat.aReaffecter > 1 ? "elles ne figurent" : "elle ne figure"} dans aucun récapitulatif tant que ce n'est pas fait.`, { couleur: GRIS, taille: 9 });
  }

  // --- Pied de chaque page : la mention fiscale (dernière page) et la numérotation -----------------------------------------------
  const pages = pdf.getPages();
  const mention = coupe("Ces chiffres préparent votre déclaration ; ils ne remplacent pas un conseil fiscal. Vérifiez les seuils et les numéros de ligne sur les formulaires de l'année, et le choix du régime avec votre conseiller.", normal, 8.5, UTILE - 20);
  const derniere = pages[pages.length - 1];
  rectangleRond(derniere, MARGE, 40, UTILE, 12 + 11 * mention.length, 6, { fond: LAVE });
  mention.forEach((l, i) => derniere.drawText(net(l), { x: MARGE + 10, y: 40 + 12 + 11 * mention.length - 15 - 11 * i, font: normal, size: 8.5, color: GRIS }));
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: MARGE, y: 30 }, end: { x: MARGE + UTILE, y: 30 }, thickness: 0.5, color: FILET });
    p.drawText(net(`${r.bailleur.nom}, récapitulatif ${r.annee}${faitLe ? `, édité le ${dateLongue(faitLe)}` : ""}`), { x: MARGE, y: 18, font: normal, size: 8, color: GRIS });
    const num = net(`Page ${i + 1} sur ${pages.length}`);
    p.drawText(num, { x: MARGE + UTILE - normal.widthOfTextAtSize(num, 8), y: 18, font: normal, size: 8, color: GRIS });
  });
  return pdf.save();
}
