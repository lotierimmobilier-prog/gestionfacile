// Congé pour reprise du logement : planning à respecter et lettre au locataire.
// Textes visés : loi n° 89-462 du 6 juillet 1989, art. 15 (location vide : préavis de six mois) et art. 25-8 (location meublée : trois mois).
// PROJET À FAIRE VALIDER PAR UN JURISTE : formulation de la lettre, liste des bénéficiaires, protection des locataires âgés,
// notice d'information jointe au congé. Une règle de droit qui change se change ICI, à un seul endroit.
import { dateLongue } from "./dates";
import type { Courrier } from "./revision";
import { versCentimes } from "./saisie";

export type TypeReprise = "vide" | "meuble";
export type MotifConge = "reprise" | "vente";
export type ModeRemise = "lrar" | "commissaire" | "main_propre";
export type Beneficiaire = "bailleur" | "conjoint" | "pacs" | "concubin" | "ascendant" | "descendant";

export const MODES_REMISE: { code: ModeRemise; libelle: string; phrase: string }[] = [
  { code: "lrar", libelle: "Lettre recommandée avec avis de réception", phrase: "par lettre recommandée avec avis de réception" },
  { code: "commissaire", libelle: "Acte d'un commissaire de justice (ex-huissier)", phrase: "par acte d'un commissaire de justice" },
  { code: "main_propre", libelle: "Remise en main propre, contre émargement ou récépissé", phrase: "par remise en main propre, contre émargement" },
];

export const BENEFICIAIRES: { code: Beneficiaire; libelle: string; phrase: string }[] = [
  { code: "bailleur", libelle: "Moi-même (le bailleur)", phrase: "le bailleur" },
  { code: "conjoint", libelle: "Mon conjoint", phrase: "son conjoint" },
  { code: "pacs", libelle: "Mon partenaire de PACS (enregistré à la date du congé)", phrase: "son partenaire lié par un pacte civil de solidarité enregistré à la date du congé" },
  { code: "concubin", libelle: "Mon concubin (en couple notoire depuis un an au moins à la date du congé)", phrase: "son concubin notoire depuis au moins un an à la date du congé" },
  { code: "ascendant", libelle: "Un de mes ascendants, ou de ceux de mon conjoint, partenaire ou concubin", phrase: "un de ses ascendants, ou de ceux de son conjoint, partenaire ou concubin" },
  { code: "descendant", libelle: "Un de mes descendants, ou de ceux de mon conjoint, partenaire ou concubin", phrase: "un de ses descendants, ou de ceux de son conjoint, partenaire ou concubin" },
];

export const PREAVIS_MOIS: Record<TypeReprise, number> = { vide: 6, meuble: 3 };
/** Durée du bail (et de chaque reconduction) : trois ans en location vide (six ans si le bailleur est une société), un an en meublé. */
export const dureeBailMois = (type: TypeReprise, societe: boolean) => (type === "meuble" ? 12 : societe ? 72 : 36);
/** Marge conseillée avant la date limite : une recommandée non retirée se présente quinze jours avant d'être renvoyée. */
export const MARGE_ENVOI_JOURS = 15;

const jourTs = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const iso = (ts: number) => new Date(ts).toISOString().slice(0, 10);
/** Ajoute des mois « de date à date », en restant dans le mois d'arrivée (31 août moins 6 mois : 28 ou 29 février). */
export function ajouterMois(date: string, mois: number): string {
  const total = +date.slice(0, 4) * 12 + (+date.slice(5, 7) - 1) + mois;
  const annee = Math.floor(total / 12), m = total % 12;
  const dernier = new Date(Date.UTC(annee, m + 1, 0)).getUTCDate();
  return `${annee}-${String(m + 1).padStart(2, "0")}-${String(Math.min(+date.slice(8, 10), dernier)).padStart(2, "0")}`;
}
export const ajouterJours = (date: string, jours: number) => iso(jourTs(date) + jours * 86_400_000);

export type Jalon = { date: string; titre: string; detail: string; limite?: boolean };
export type Planning = {
  type: TypeReprise; motif: MotifConge; preavisMois: number;
  /** Congé pour vendre un logement loué vide : le congé vaut offre de vente au locataire, valable les deux premiers mois du préavis (loi du 6 juillet 1989, art. 15, II). */
  finOffre: string | null; echeance: string; limiteReception: string; envoiConseille: string;
  /** Date retenue pour la remise du congé (celle saisie, sinon la date conseillée). */
  remise: string; dansLesDelais: boolean; jalons: Jalon[];
  /** Vrai quand la date d'échéance a dû être reportée à la reconduction suivante. */
  reporte: boolean;
};

/**
 * Le planning d'un congé pour reprise. L'échéance retenue est la PREMIÈRE dont la date limite de réception (échéance moins préavis)
 * n'est pas dépassée à la date de remise prévue : sinon le congé serait sans effet à cette échéance et le bail se reconduirait.
 */
export function planningReprise(d: { motif?: MotifConge; type: TypeReprise; dateDebut: string; dateFin: string | null; societe: boolean; aujourdhui: string; remise?: string | null }): Planning {
  const preavis = PREAVIS_MOIS[d.type], duree = dureeBailMois(d.type, d.societe);
  const reference = d.remise && d.remise >= d.aujourdhui ? d.remise : d.aujourdhui;
  const premiere = d.dateFin ?? ajouterMois(d.dateDebut, duree);
  let echeance = premiere;
  while (ajouterMois(echeance, -preavis) < reference) echeance = ajouterMois(echeance, duree);
  const limite = ajouterMois(echeance, -preavis);
  const conseille = ajouterJours(limite, -MARGE_ENVOI_JOURS);
  const envoiConseille = conseille < d.aujourdhui ? d.aujourdhui : conseille;
  const remise = d.remise && d.remise >= d.aujourdhui ? d.remise : envoiConseille;
  const motif = d.motif ?? "reprise";
  // Offre de vente au locataire : seulement pour un congé pour vendre d'un logement loué vide.
  const finOffre = motif === "vente" && d.type === "vide" ? ajouterMois(remise, 2) : null;
  const jalons: Jalon[] = [
    { date: d.aujourdhui, titre: "Préparer le congé", detail: motif === "vente"
      ? `${d.type === "vide" ? "Fixer le prix et les conditions de la vente, joindre le texte du II de l'article 15 de la loi du 6 juillet 1989 (à valider), " : ""}signer la lettre, joindre la notice d'information officielle (arrêté du 13 décembre 2017, à valider).`
      : "Vérifier le bénéficiaire et le motif, signer la lettre, joindre la notice d'information officielle (arrêté du 13 décembre 2017, à valider)." },
    { date: envoiConseille, titre: "Envoi conseillé", detail: `Quinze jours avant la date limite, pour laisser le temps à une recommandée d'être présentée.` },
    { date: limite, titre: "Date limite : le locataire doit avoir reçu le congé", detail: "Pour une recommandée, la date de première présentation compte. Passé ce jour, le congé ne vaut que pour l'échéance suivante.", limite: true },
    ...(finOffre ? [{ date: finOffre, titre: "Fin de l'offre de vente au locataire", detail: "L'offre vaut pendant les deux premiers mois du préavis. Sans acceptation à cette date, le locataire n'a plus de titre d'occupation et la vente à un tiers redevient possible. S'il accepte, il dispose de deux mois à compter de l'envoi de sa réponse pour signer l'acte (quatre mois s'il recourt à un prêt)." }] : []),
    { date: echeance, titre: "Fin du bail : le locataire quitte le logement", detail: "Clés remises, état des lieux de sortie contradictoire le jour du départ. Le locataire peut partir plus tôt." },
    { date: ajouterMois(echeance, 1), titre: "Dépôt de garantie, si le logement est conforme", detail: "Un mois après la remise des clés (deux mois si l'état des lieux de sortie diffère de celui d'entrée)." },
  ].sort((a, b) => a.date.localeCompare(b.date));
  return { type: d.type, motif, finOffre, preavisMois: preavis, echeance, limiteReception: limite, envoiConseille, remise, dansLesDelais: remise <= limite, jalons, reporte: echeance !== premiere };
}

const beneficiaire = (code: Beneficiaire) => BENEFICIAIRES.find((b) => b.code === code) ?? BENEFICIAIRES[0];
const mode = (code: ModeRemise) => MODES_REMISE.find((m) => m.code === code) ?? MODES_REMISE[0];

export function composerLettreReprise(d: {
  bailleur: string; locataire: string; logement: string; type: TypeReprise; dateBail: string; planning: Planning;
  beneficiaire: Beneficiaire; nomBeneficiaire: string; adresseBeneficiaire: string; mode: ModeRemise;
}): Courrier {
  const p = d.planning, b = beneficiaire(d.beneficiaire);
  const article = d.type === "meuble" ? "25-8" : "15";
  const soi = d.beneficiaire === "bailleur";
  const habiter = soi ? "pour y habiter moi-même" : `pour y loger ${b.phrase}`;
  return {
    titre: "Congé pour reprise du logement",
    paragraphes: [
      `${d.locataire},`,
      `Conformément à l'article ${article} de la loi n° 89-462 du 6 juillet 1989, je vous donne congé du logement situé ${d.logement}, que vous occupez en vertu du bail conclu le ${dateLongue(d.dateBail)}, pour le motif suivant : reprise du logement ${habiter}.`,
      soi
        ? `Je l'occuperai comme résidence principale. Mes coordonnées figurent en en-tête de cette lettre.`
        : `Le logement sera occupé comme résidence principale par ${d.nomBeneficiaire}, ${b.phrase}, demeurant ${d.adresseBeneficiaire}.`,
      `Ce congé met fin au bail le ${dateLongue(p.echeance)}, date d'échéance du bail. Il vous est notifié ${mode(d.mode).phrase}, au moins ${p.preavisMois} mois avant cette date. Vous devrez avoir libéré le logement et remis les clés au plus tard ce jour-là ; un état des lieux de sortie sera établi avec vous.`,
      `Vous pouvez quitter le logement avant cette date, en m'en informant : vous ne devrez alors le loyer et les charges que pour le temps où vous l'aurez réellement occupé.`,
      `Vous pouvez contester ce congé, notamment le caractère réel et sérieux du motif, devant le juge. Une notice d'information sur vos droits est jointe à cette lettre.`,
    ],
    lignes: [
      ["Logement", d.logement], ["Bail conclu le", dateLongue(d.dateBail)], ["Motif", "Reprise pour habiter"],
      ["Occupant prévu", soi ? "Le bailleur" : `${d.nomBeneficiaire}, ${b.phrase}`], ["Préavis", `${p.preavisMois} mois`], ["Fin du bail", dateLongue(p.echeance)],
    ],
    mention: `Fait le ${dateLongue(p.remise)}.`,
    nomFichier: `conge-reprise-${p.echeance}.pdf`,
  };
}

const eurosEntiers = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d),)/g, " ")} €`;

/**
 * Congé pour vendre. Location vide : le congé vaut offre de vente au locataire, au prix indiqué, valable les deux premiers mois du préavis (art. 15, II, loi du
 * 6 juillet 1989). Location meublée : pas d'offre au locataire. À valider par un juriste : le congé pour vendre doit reproduire le texte du II de l'article 15.
 */
export function composerLettreVente(d: {
  bailleur: string; locataire: string; logement: string; type: TypeReprise; dateBail: string; planning: Planning; mode: ModeRemise; prixCents: number | null; conditions: string;
}): Courrier {
  const p = d.planning, vide = d.type === "vide";
  const article = vide ? "15" : "25-8";
  const paragraphes = [
    `${d.locataire},`,
    `Conformément à l'article ${article} de la loi n° 89-462 du 6 juillet 1989, je vous donne congé du logement situé ${d.logement}, que vous occupez en vertu du bail conclu le ${dateLongue(d.dateBail)}, pour le motif suivant : vente du logement.`,
  ];
  if (vide && d.prixCents && p.finOffre) {
    paragraphes.push(
      `Prix et conditions de la vente projetée : le logement est proposé à la vente au prix de ${eurosEntiers(d.prixCents)}${d.conditions ? `. ${d.conditions.replace(/[.\s]+$/, "")}` : ""}.`,
      `Ce congé vaut offre de vente à votre profit. Cette offre est valable pendant les deux premiers mois du préavis, soit jusqu'au ${dateLongue(p.finOffre)}. À l'expiration de ce délai, si vous n'avez pas accepté l'offre, vous serez déchu de plein droit de tout titre d'occupation sur le logement.`,
      `Si vous acceptez, vous disposez d'un délai de deux mois à compter de la date d'envoi de votre réponse pour réaliser l'acte de vente. Si vous indiquez dans votre réponse que vous recourez à un prêt, l'acceptation est subordonnée à son obtention et ce délai est porté à quatre mois.`,
    );
  }
  paragraphes.push(
    `Ce congé met fin au bail le ${dateLongue(p.echeance)}, date d'échéance du bail. Il vous est notifié ${MODES_REMISE.find((m) => m.code === d.mode)?.phrase ?? "par lettre recommandée avec avis de réception"}, au moins ${p.preavisMois} mois avant cette date. Vous devrez avoir libéré le logement et remis les clés au plus tard ce jour-là ; un état des lieux de sortie sera établi avec vous.`,
    `Vous pouvez quitter le logement avant cette date, en m'en informant : vous ne devrez alors le loyer et les charges que pour le temps où vous l'aurez réellement occupé.`,
    `Vous pouvez contester ce congé devant le juge. Une notice d'information sur vos droits est jointe à cette lettre.`,
  );
  const lignes: [string, string][] = [["Logement", d.logement], ["Bail conclu le", dateLongue(d.dateBail)], ["Motif", "Vente du logement"]];
  if (vide && d.prixCents && p.finOffre) lignes.push(["Prix proposé", eurosEntiers(d.prixCents)], ["Offre valable jusqu'au", dateLongue(p.finOffre)]);
  lignes.push(["Préavis", `${p.preavisMois} mois`], ["Fin du bail", dateLongue(p.echeance)]);
  return { titre: "Congé pour vendre le logement", paragraphes, lignes, mention: `Fait le ${dateLongue(p.remise)}.`, nomFichier: `conge-vente-${p.echeance}.pdf` };
}

/** Le planning, mis en forme comme document pour le bailleur (une ligne par date). */
export function composerPlanningReprise(d: { bailleur: string; locataire: string; logement: string; planning: Planning; faitLe: string }): Courrier {
  const p = d.planning;
  return {
    titre: d.planning.motif === "vente" ? "Planning du congé pour vendre" : "Planning du congé pour reprise",
    paragraphes: [
      `Logement : ${d.logement}. Locataire : ${d.locataire}.`,
      `Le préavis est de ${p.preavisMois} mois. Pour prendre fin le ${dateLongue(p.echeance)}, le congé doit avoir été reçu par le locataire au plus tard le ${dateLongue(p.limiteReception)}.`,
      p.reporte ? "ATTENTION : l'échéance du bail la plus proche est déjà trop proche pour respecter le préavis. Le congé ne peut prendre effet qu'à l'échéance indiquée ci-dessus, après reconduction du bail." : "La remise prévue respecte ce délai.",
      "À valider par un juriste avant envoi : ce planning est une aide et ne remplace pas un conseil juridique.",
    ],
    lignes: p.jalons.map((j) => [dateLongue(j.date), `${j.titre}. ${j.detail}`] as [string, string]),
    mention: `Établi le ${dateLongue(d.faitLe)}.`,
    nomFichier: `planning-${p.motif === "vente" ? "vente" : "reprise"}-${p.echeance}.pdf`,
  };
}

export type ParametresReprise = { motif: MotifConge; prixCents: number | null; conditions: string; beneficiaire: Beneficiaire; nom: string; adresse: string; mode: ModeRemise; remise: string | null; age65: boolean };

/** Lit et nettoie les réponses du formulaire (adresse de la page). Une valeur inconnue retombe sur le choix par défaut. */
export function lireParametresReprise(q: Record<string, string | string[] | undefined>): ParametresReprise {
  const un = (c: string) => { const v = q[c]; return (Array.isArray(v) ? v[0] : v)?.trim() ?? ""; };
  const propre = (t: string, max: number) => t.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").slice(0, max);
  const prix = un("prix") ? versCentimes(un("prix")) : null;
  return {
    motif: un("motif") === "vente" ? "vente" : "reprise", prixCents: prix && prix > 0 ? prix : null, conditions: propre(un("conditions"), 600),
    beneficiaire: BENEFICIAIRES.some((b) => b.code === un("beneficiaire")) ? (un("beneficiaire") as Beneficiaire) : "bailleur",
    nom: propre(un("nom"), 120), adresse: propre(un("adresse"), 200),
    mode: MODES_REMISE.some((m) => m.code === un("mode")) ? (un("mode") as ModeRemise) : "lrar",
    remise: /^\d{4}-\d{2}-\d{2}$/.test(un("remise")) ? un("remise") : null, age65: un("age65") === "1",
  };
}

/** Ce qui manque pour délivrer la lettre : le bénéficiaire autre que le bailleur doit être nommé et localisé. */
export const erreurReprise = (p: ParametresReprise, type?: TypeReprise) => {
  if (p.motif === "vente") return (type ?? "vide") === "vide" && !p.prixCents ? "Indiquez le prix de vente : le congé vaut offre de vente au locataire, qui doit en connaître le prix." : null;
  return p.beneficiaire !== "bailleur" && (!p.nom || !p.adresse) ? "Indiquez le nom et l'adresse de la personne qui occupera le logement." : null;
};

// --- Préavis reçu du locataire --------------------------------------------------------------------------------------------
export const MODES_RECEPTION_PREAVIS: { code: ModeRemise; libelle: string }[] = [
  { code: "lrar", libelle: "Lettre recommandée avec avis de réception" },
  { code: "commissaire", libelle: "Acte d'un commissaire de justice (ex-huissier)" },
  { code: "main_propre", libelle: "Remise en main propre, contre récépissé ou émargement" },
];
export const libelleModeReception = (code: string) => MODES_RECEPTION_PREAVIS.find((m) => m.code === code)?.libelle ?? code;
