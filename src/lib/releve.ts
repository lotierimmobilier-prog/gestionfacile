// Lecture d'un relevé bancaire téléchargé sur le site de la banque, et proposition de rapprochement.
// Trois formats : CSV (le plus courant), OFX et CAMT.053 (XML bancaire européen). Aucune connexion à la banque.
// Seuls les crédits (argent reçu) nous intéressent : un loyer est une entrée d'argent.

export type LigneReleve = { date: string; libelle: string; montantCents: number; /** Référence stable donnée par la banque (open banking) : elle identifie l'opération d'une lecture à l'autre. */ reference?: string };
export type FormatReleve = "csv" | "ofx" | "camt" | "qif";
export type ResultatLecture = { lignes: LigneReleve[]; format: FormatReleve; ignorees: number };
export class ErreurReleve extends Error {}

export const TAILLE_MAX = 2_000_000;
export const LIGNES_MAX = 5000;

/** Décode un fichier : UTF-8 si possible, sinon Windows-1252 (cas fréquent des exports de banque). */
export function decoder(octets: Uint8Array): string {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(octets).replace(/^﻿/, ""); }
  catch { return new TextDecoder("windows-1252").decode(octets); }
}

/**
 * « 1 234,56 », « -12.5 », « 1.234,56 », « (12,00) » → centimes ; null si ce n'est pas un montant lisible.
 * Règle reprise de Collab (montant-releve.ts, contrôle du 8 septembre 2026) : le DERNIER séparateur est la virgule
 * décimale, l'autre sépare les milliers ; un séparateur seul est décimal. Un export au point décimal (« 750.00 »)
 * ne devient donc jamais 75 000 €. Plus de deux décimales (« 1.234 ») : on refuse de deviner, la ligne est
 * signalée comme illisible plutôt que lue avec un montant mille fois faux.
 */
export function lireMontant(brut: string): number | null {
  let t = brut.replace(/[\s  €$£]/g, "");
  if (!t) return null;
  let negatif = false;
  if (/^\(.*\)$/.test(t)) { negatif = true; t = t.slice(1, -1); }
  if (t.startsWith("+")) t = t.slice(1);
  if (t.startsWith("-")) { negatif = !negatif; t = t.slice(1); }
  if (t.endsWith("-")) { negatif = !negatif; t = t.slice(0, -1); }
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const sep = Math.max(t.lastIndexOf(","), t.lastIndexOf("."));
  let entier = t, decimales = "";
  if (sep >= 0) { entier = t.slice(0, sep); decimales = t.slice(sep + 1); }
  // Deux séparateurs différents : celui qui n'est pas le dernier sépare les milliers. Deux fois le même : illisible.
  const autre = t[sep] === "," ? "." : ",";
  if (entier.includes(t[sep] ?? "\0")) return null;
  entier = entier.split(autre).join("");
  if (!/^\d+$/.test(entier) || (decimales !== "" && !/^\d{1,2}$/.test(decimales))) return null;
  const cents = Number(entier) * 100 + Number((decimales + "00").slice(0, 2));
  return negatif ? -cents : cents;
}

/** « 05/11/2026 », « 5-11-26 », « 2026-11-05 », « 20261105 » → 2026-11-05 ; null sinon. */
export function lireDate(brut: string): string | null {
  const t = brut.trim().slice(0, 10).replace(/T.*/, "");
  let a: string, m: string, j: string, r: RegExpMatchArray | null;
  if ((r = t.match(/^(\d{4})-(\d{2})-(\d{2})$/))) [, a, m, j] = r;
  else if ((r = t.match(/^(\d{4})(\d{2})(\d{2})$/))) [, a, m, j] = r;
  else if ((r = t.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/))) [, j, m, a] = r;
  else if ((r = t.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2})$/))) { [, j, m] = r; a = `20${r[3]}`; }
  else return null;
  const d = new Date(Date.UTC(+a, +m - 1, +j));
  if (d.getUTCFullYear() !== +a || d.getUTCMonth() !== +m - 1 || d.getUTCDate() !== +j) return null;
  return `${a}-${m.padStart(2, "0")}-${j.padStart(2, "0")}`;
}

const nettoyer = (t: string) => t.replace(/\s+/g, " ").trim();
const sansAccent = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// --- CSV -------------------------------------------------------------------------------------------
function decouperCsv(texte: string, sep: string): string[][] {
  const lignes: string[][] = [];
  let ligne: string[] = [], champ = "", guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guillemets) {
      if (c === '"' && texte[i + 1] === '"') { champ += '"'; i++; } else if (c === '"') guillemets = false; else champ += c;
    } else if (c === '"') guillemets = true;
    else if (c === sep) { ligne.push(champ); champ = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texte[i + 1] === "\n") i++;
      ligne.push(champ); champ = "";
      if (ligne.some((x) => x.trim())) lignes.push(ligne);
      ligne = [];
    } else champ += c;
  }
  ligne.push(champ);
  if (ligne.some((x) => x.trim())) lignes.push(ligne);
  return lignes;
}

const EST_DATE = /^date/, EST_LIBELLE = /libelle|intitule|description|motif|detail|operation|reference|memo|label/;
const EST_CREDIT = /^(credit|montant credit|entree|recette)/, EST_DEBIT = /^(debit|montant debit|sortie|depense)/, EST_MONTANT = /^(montant|amount|somme|valeur)/;

export function lireCsv(texte: string): ResultatLecture {
  // Le séparateur est celui qui revient le plus dans les premières lignes.
  const echantillon = texte.split(/\r?\n/).slice(0, 15).join("\n");
  const sep = [";", "\t", ",", "|"].map((s) => [s, echantillon.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const lignes = decouperCsv(texte, sep);
  // L'en-tête est la première ligne qui contient une colonne de date et une de montant ; ce qui précède (titre, solde) est ignoré.
  let entete = -1, cols = { date: -1, libelles: [] as number[], credit: -1, debit: -1, montant: -1 };
  for (let i = 0; i < Math.min(lignes.length, 30); i++) {
    const noms = lignes[i].map((x) => sansAccent(nettoyer(x)));
    const date = noms.findIndex((n) => EST_DATE.test(n));
    const credit = noms.findIndex((n) => EST_CREDIT.test(n)), debit = noms.findIndex((n) => EST_DEBIT.test(n));
    const montant = noms.findIndex((n, k) => EST_MONTANT.test(n) && k !== credit && k !== debit);
    if (date >= 0 && (credit >= 0 || montant >= 0)) {
      entete = i; cols = { date, credit, debit, montant, libelles: noms.map((n, k) => (EST_LIBELLE.test(n) && k !== date && k !== credit && k !== debit && k !== montant ? k : -1)).filter((k) => k >= 0) };
      break;
    }
  }
  if (entete < 0) throw new ErreurReleve("Colonnes introuvables : le fichier doit avoir au moins une colonne « Date » et une colonne « Montant » (ou « Crédit »).");
  if (cols.libelles.length === 0) cols.libelles = lignes[entete].map((_, k) => k).filter((k) => ![cols.date, cols.credit, cols.debit, cols.montant].includes(k));

  const res: LigneReleve[] = []; let ignorees = 0;
  for (const l of lignes.slice(entete + 1)) {
    const date = lireDate(l[cols.date] ?? "");
    let cents: number | null;
    if (cols.credit >= 0) {
      const c = lireMontant(l[cols.credit] ?? ""), d = cols.debit >= 0 ? lireMontant(l[cols.debit] ?? "") : null;
      cents = c !== null && c !== 0 ? Math.abs(c) : d !== null && d !== 0 ? -Math.abs(d) : null;
    } else cents = lireMontant(l[cols.montant] ?? "");
    if (!date || cents === null) { ignorees++; continue; }   // ligne de total, de solde, ou illisible
    if (cents <= 0) continue;                                // une dépense n'est pas un loyer
    res.push({ date, libelle: nettoyer(cols.libelles.map((k) => l[k] ?? "").join(" ")), montantCents: cents });
  }
  return { lignes: res, format: "csv", ignorees };
}

// --- OFX -------------------------------------------------------------------------------------------
export function lireOfx(texte: string): ResultatLecture {
  const res: LigneReleve[] = []; let ignorees = 0;
  const balise = (bloc: string, nom: string) => bloc.match(new RegExp(`<${nom}>([^<\\r\\n]*)`, "i"))?.[1]?.trim() ?? "";
  for (const bloc of texte.split(/<STMTTRN>/i).slice(1)) {
    const date = lireDate(balise(bloc, "DTPOSTED").slice(0, 8)), cents = lireMontant(balise(bloc, "TRNAMT"));
    if (!date || cents === null) { ignorees++; continue; }
    if (cents <= 0) continue;
    res.push({ date, libelle: nettoyer(`${balise(bloc, "NAME")} ${balise(bloc, "MEMO")}`), montantCents: cents });
  }
  return { lignes: res, format: "ofx", ignorees };
}

// --- CAMT.053 --------------------------------------------------------------------------------------
const decodeXml = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
export function lireCamt(texte: string): ResultatLecture {
  const res: LigneReleve[] = []; let ignorees = 0;
  const premier = (bloc: string, chemin: string[]) => {
    let r = bloc;
    for (const n of chemin) { const m = r.match(new RegExp(`<(?:\\w+:)?${n}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${n}>`)); if (!m) return ""; r = m[1]; }
    return r.replace(/<[^>]+>/g, "").trim();
  };
  for (const e of texte.split(/<(?:\w+:)?Ntry>/).slice(1)) {
    const entree = e.split(/<\/(?:\w+:)?Ntry>/)[0];
    const sens = premier(entree, ["CdtDbtInd"]), cents = lireMontant(premier(entree, ["Amt"]));
    const date = lireDate(premier(entree, ["BookgDt", "Dt"]) || premier(entree, ["BookgDt", "DtTm"]) || premier(entree, ["ValDt", "Dt"]));
    if (!date || cents === null) { ignorees++; continue; }
    if (sens !== "CRDT" || cents <= 0) continue;
    const tiers = premier(entree, ["RltdPties", "Dbtr", "Nm"]) || premier(entree, ["RltdPties", "Dbtr", "Pty", "Nm"]);
    const motifs = [...entree.matchAll(/<(?:\w+:)?Ustrd>([\s\S]*?)<\/(?:\w+:)?Ustrd>/g)].map((m) => m[1]);
    res.push({ date, libelle: nettoyer(decodeXml([tiers, ...motifs, premier(entree, ["AddtlNtryInf"])].filter(Boolean).join(" "))), montantCents: cents });
  }
  return { lignes: res, format: "camt", ignorees };
}

// --- QIF -------------------------------------------------------------------------------------------
// Lignes préfixées (D date, T montant, P bénéficiaire, M mémo), enregistrements séparés par « ^ ».
export function lireQif(texte: string): ResultatLecture {
  const res: LigneReleve[] = []; let ignorees = 0;
  for (const bloc of texte.split(/^\^\s*$/m)) {
    const champs = new Map<string, string>();
    for (const l of bloc.split(/\r?\n/)) if (/^[DTPMN]/.test(l) && !champs.has(l[0])) champs.set(l[0], l.slice(1).trim());
    if (!champs.has("D") && !champs.has("T")) continue;
    const date = lireDate((champs.get("D") ?? "").replace(/'/g, "/")), cents = lireMontant(champs.get("T") ?? "");
    if (!date || cents === null) { ignorees++; continue; }
    if (cents <= 0) continue;
    res.push({ date, libelle: nettoyer(`${champs.get("P") ?? ""} ${champs.get("M") ?? ""}`), montantCents: cents });
  }
  return { lignes: res, format: "qif", ignorees };
}

/** Reconnaît le format et lit le fichier. */
export function lireReleve(octets: Uint8Array): ResultatLecture {
  if (octets.length === 0) throw new ErreurReleve("Le fichier est vide.");
  if (octets.length > TAILLE_MAX) throw new ErreurReleve("Le fichier dépasse 2 Mo. Téléchargez un relevé plus court (un mois ou un trimestre).");
  const texte = decoder(octets);
  const r = /<(?:\w+:)?Ntry>/.test(texte) ? lireCamt(texte) : /<STMTTRN>/i.test(texte) ? lireOfx(texte) : /^!Type:/im.test(texte) ? lireQif(texte) : lireCsv(texte);
  if (r.lignes.length > LIGNES_MAX) throw new ErreurReleve(`Le fichier contient plus de ${LIGNES_MAX} entrées d'argent. Téléchargez un relevé plus court.`);
  return r;
}

// --- Rapprochement ---------------------------------------------------------------------------------
export type OrganismeAide = "caf" | "msa";
export type CandidatBail = {
  bailId: string; designation: string; locataires: string; mensualiteCents: number; soldeCents: number;
  /** Aide au logement prévue (CAF ou MSA) : sert à reconnaître ce que le locataire paie lui-même (échéance − aide) et le virement de l'organisme. */
  aideCents?: number; aideOrganisme?: OrganismeAide | null;
  /** Ce qui reste dû sur chaque échéance de loyer échue ou en cours (un virement de solde ou de reliquat). */
  restesCents?: number[];
};
export type Proposition = { bailId: string; sur: "nom et montant" | "nom" | "montant" | "aide" } | null;

const MOTS_BANALS = new Set(["mme", "mlle", "mr", "m", "monsieur", "madame", "loyer", "virement", "vir", "sepa", "inst", "de", "du", "la", "le", "et", "ou", "avec", "pour", "sur", "par"]);
const mots = (t: string) => sansAccent(t).split(/[^a-z0-9]+/).filter((m) => m.length >= 3 && !MOTS_BANALS.has(m));

/**
 * Qui verse, d'après le libellé du virement : « CAF », « MSA » ou « PRESTATIONS FAMILIALES » désignent un organisme d'aide au logement.
 * Un mot entier seulement (« CAFE » n'est pas la CAF). Aucun nom d'organisme : null, c'est le locataire (ou un tiers) qui paie.
 */
export function organismeDuLibelle(libelle: string): OrganismeAide | null {
  const t = ` ${sansAccent(libelle).replace(/\bm\.s\.a\b/g, "msa").replace(/\bc\.a\.f\b/g, "caf").replace(/[^a-z0-9]+/g, " ")} `;
  if (t.includes(" msa ") || t.includes(" mutualite sociale agricole ")) return "msa";
  if (t.includes(" caf ") || t.includes(" prestations familiales ") || t.includes(" prestation familiale ") || t.includes(" allocations familiales ")) return "caf";
  return null;
}

/** Les sommes qu'un locataire peut virer pour une location : échéance, solde, échéance − aide prévue, ce qui reste dû d'une échéance (avec ou sans l'aide). */
export function montantsAttendus(c: CandidatBail): number[] {
  const m = new Set<number>([c.mensualiteCents]);
  if (c.soldeCents > 0) m.add(c.soldeCents);
  const aide = c.aideCents ?? 0;
  if (aide > 0 && aide < c.mensualiteCents) m.add(c.mensualiteCents - aide);
  for (const reste of c.restesCents ?? []) {
    if (reste > 0) m.add(reste);
    if (aide > 0 && aide < reste) m.add(reste - aide);
  }
  return [...m];
}

/**
 * Cherche à quelle location correspond une entrée d'argent.
 * « nom et montant » : le nom du locataire figure dans le libellé et la somme est attendue du locataire (voir montantsAttendus) : sûr.
 * « aide » : le libellé nomme la CAF ou la MSA et la somme est l'aide prévue d'une seule location : proposé, à confirmer.
 * « nom » ou « montant » seul : proposé, mais à confirmer ; un montant n'est proposé que s'il désigne une seule location.
 */
export function proposer(ligne: LigneReleve, candidats: CandidatBail[]): Proposition {
  const organisme = organismeDuLibelle(ligne.libelle);
  if (organisme) {
    const aides = candidats.filter((c) => (c.aideCents ?? 0) > 0 && c.aideCents === ligne.montantCents && (!c.aideOrganisme || c.aideOrganisme === organisme));
    if (aides.length === 1) return { bailId: aides[0].bailId, sur: "aide" };
  }
  const libelle = new Set(mots(ligne.libelle));
  const note = candidats.map((c) => {
    // Plus le libellé reprend de mots du nom, plus la proposition est sûre : « Camille Durand » l'emporte sur « Léa Durand ».
    const nomScore = new Set(mots(c.locataires).filter((m) => libelle.has(m))).size;
    const montantTrouve = montantsAttendus(c).includes(ligne.montantCents);
    return { c, nomScore, montantTrouve };
  });
  const unique = <T extends { nomScore: number }>(liste: T[]) => {
    const max = Math.max(0, ...liste.map((n) => n.nomScore));
    const meilleurs = liste.filter((n) => n.nomScore === max);
    return meilleurs.length === 1 ? meilleurs[0] : null;
  };
  const sur = unique(note.filter((n) => n.nomScore > 0 && n.montantTrouve));
  if (sur) return { bailId: sur.c.bailId, sur: "nom et montant" };
  const parNom = unique(note.filter((n) => n.nomScore > 0));
  if (parNom) return { bailId: parNom.c.bailId, sur: "nom" };
  const parMontant = note.filter((n) => n.montantTrouve);
  if (note.every((n) => n.nomScore === 0) && parMontant.length === 1) return { bailId: parMontant[0].c.bailId, sur: "montant" };
  return null;
}

// --- Doublon avec une saisie à la main ------------------------------------------------------------
export type PaiementSaisi = { id: string; bailId: string; montantCents: number; date: string };

const jours = (iso: string) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000);

/**
 * Un paiement déjà saisi à la main qui ressemble à cette entrée de relevé : même somme, trois jours près,
 * et pas encore rattaché à un relevé. Même règle que la base (rapprocher_ligne) ; sert à prévenir avant le clic.
 */
export function paiementSemblable(ligne: LigneReleve, paiements: PaiementSaisi[], dejaRattaches: Set<string>): PaiementSaisi | null {
  return paiements
    .filter((p) => p.montantCents === ligne.montantCents && !dejaRattaches.has(p.id) && Math.abs(jours(p.date) - jours(ligne.date)) <= 3)
    .sort((a, b) => Math.abs(jours(a.date) - jours(ligne.date)) - Math.abs(jours(b.date) - jours(ligne.date)))[0] ?? null;
}
