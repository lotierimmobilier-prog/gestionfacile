// Le tableau de bord dit quoi faire : liste priorisée, une action par ligne.
// Ordre : d'abord les tâches d'action (rapprochement, préavis, dépôts à restituer, révisions, attestations d'assurance),
// puis UNE carte qui résume les loyers en retard, puis le reste. Au-delà de SEUIL_REGROUPEMENT éléments d'un même type,
// une carte unique (« 8 révisions à faire ») remplace le détail ; en dessous, le détail est gardé.
import { LIBELLE_EN_RETARD } from "./solde-location";
import { euros } from "./argent";
import { dateLongue } from "./dates";
import { etatQuota } from "./offres";
import { pluriel, totalRetards } from "./retards";
import type { Quota } from "./types";

export type Tache = { code: string; titre: string; detail: string; action: string; href: string; ton: "info" | "alerte" | "bloquant"; etiquette?: string };

/** Au-delà de ce nombre d'éléments d'un même type, le tableau de bord les regroupe en une seule carte. */
export const SEUIL_REGROUPEMENT = 5;

const RANG_TON = { info: 0, alerte: 1, bloquant: 2 } as const;
const plusUrgent = (tons: Tache["ton"][]): Tache["ton"] => tons.reduce((m, t) => (RANG_TON[t] > RANG_TON[m] ? t : m), "info" as Tache["ton"]);

export type EtatCompte = {
  lotsReels: number; lotsExemple: number; quota: Quota;
  joursEssai: number | null; peutGerer: boolean;
  /** Départs ouverts : dépôts de garantie à restituer. */
  departs?: { bailId: string; locataire: string; dateLimite: string; enRetard: boolean }[];
  /** Préavis reçus et en cours (déjà triés par date de fin) : l'état des lieux de sortie est à fixer. */
  preavis?: { bailId: string; locataire: string; fin: string; jours: number; titre: string }[];
  /** Attestations d'assurance habitation à demander ou à renouveler (une ligne par location). */
  assurances?: { bailId: string; locataire: string; titre: string; expiree: boolean }[];
  /** Documents de Signabail ou Constatio refusés ces derniers jours (espace plein, fichier trop lourd…). */
  documentsRefuses?: number;
  /** Le bailleur n'a pas d'adresse : ses quittances partiraient sans l'identifier. */
  bailleurAConfigurer?: boolean;
  /** Aucun compte où les locataires paient n'est renseigné alors qu'une location est en cours. */
  paiementAConfigurer?: boolean;
  /** Autorisations bancaires à renouveler (ou déjà expirées) : sans elles, les virements ne sont plus lus. */
  banques?: { nom: string; jours: number }[];
  /** Entrées d'un relevé bancaire importé, pas encore rapprochées. */
  releves?: number;
  /** Baux arrivés à leur date de révision annuelle. */
  revisions?: number;
  /** Demandes de réparation faites par des locataires, à accepter ou refuser. */
  demandesLocataires?: number;
  /** Tâches saisies par le bailleur, en retard ou proches (déjà triées par échéance). */
  rappels?: { id: string; titre: string; jours: number }[];
  /** Loyers en retard, une ligne par location : résumés en UNE carte, le détail (tri, filtre) est dans la page « Retards ». `depuis` : échéance impayée la plus ancienne. */
  retards?: { bailId: string; locataire: string; logement: string; resteCents: number; echeances: number; depuis?: string }[];
};

export function listeAFaire(etat: EtatCompte): Tache[] {
  if (!etat.peutGerer) return [];
  const taches: Tache[] = [];
  if (etat.joursEssai !== null && etat.joursEssai < 0) {
    taches.push({ code: "essai_termine", ton: "bloquant", titre: "Votre période d'essai est terminée",
      detail: "Vos données restent consultables. Choisissez une offre pour continuer à les modifier.",
      action: "Voir les offres", href: "/abonnement" });
  } else if (etat.joursEssai !== null && etat.joursEssai <= 7) {
    taches.push({ code: "essai_fin_proche", ton: "alerte",
      titre: etat.joursEssai === 0 ? "Votre essai se termine aujourd'hui" : `Votre essai se termine dans ${etat.joursEssai} jour${etat.joursEssai > 1 ? "s" : ""}`,
      detail: "Choisissez votre offre pour ne rien interrompre.", action: "Voir les offres", href: "/abonnement" });
  }

  // 1. Tâches d'action : ce que le bailleur doit faire lui-même.
  if (etat.releves) {
    taches.push({ code: "releve_a_rapprocher", ton: "info", titre: `${etat.releves} entrée${etat.releves > 1 ? "s" : ""} de votre relevé à rapprocher`,
      detail: "Chaque virement reçu doit être rattaché au bon locataire pour enregistrer le paiement.", action: "Rapprocher", href: "/rapprochement" });
  }
  const preavis = etat.preavis ?? [];
  if (preavis.length > SEUIL_REGROUPEMENT) {
    const proche = preavis.reduce((m, p) => (p.jours < m.jours ? p : m));
    taches.push({ code: "preavis", ton: plusUrgent(preavis.map((p) => (p.jours <= 7 ? "alerte" : "info"))),
      titre: `${preavis.length} préavis en cours, états des lieux de sortie à fixer`,
      detail: `Le plus proche se termine le ${dateLongue(proche.fin)} (${proche.locataire}).`, action: "Voir les locations", href: "/locations" });
  } else {
    for (const pr of preavis) {
      taches.push({ code: `preavis_${pr.bailId}`, ton: pr.jours <= 7 ? "alerte" : "info", etiquette: pr.jours <= 7 ? "Bientôt" : undefined,
        titre: pr.titre,
        detail: pr.jours === 0 ? "Le préavis se termine aujourd'hui." : `Le préavis se termine dans ${pr.jours} jour${pr.jours > 1 ? "s" : ""} : le locataire peut quitter le logement d'ici là.`,
        action: "Voir le préavis", href: `/locations/${pr.bailId}#preavis` });
    }
  }
  const departs = etat.departs ?? [];
  if (departs.length > SEUIL_REGROUPEMENT) {
    const enRetard = departs.filter((d) => d.enRetard).length;
    const limite = departs.reduce((m, d) => (d.dateLimite < m ? d.dateLimite : m), departs[0].dateLimite);
    taches.push({ code: "departs", ton: enRetard ? "bloquant" : "alerte", etiquette: enRetard ? "En retard" : "Délai légal",
      titre: `${departs.length} dépôts de garantie à restituer`,
      detail: enRetard ? `${pluriel(enRetard, "délai est dépassé", "délais sont dépassés")} : une majoration s'ajoute chaque mois.` : `Le plus proche est à rendre au plus tard le ${dateLongue(limite)}.`,
      action: "Voir les départs", href: "/departs" });
  } else {
    for (const d of departs) {
      taches.push({ code: `depart_${d.bailId}`, ton: d.enRetard ? "bloquant" : "alerte", etiquette: d.enRetard ? "En retard" : "Délai légal",
        titre: `${d.locataire} : dépôt de garantie à restituer`,
        detail: d.enRetard ? `Le délai est dépassé depuis le ${dateLongue(d.dateLimite)} : une majoration s'ajoute chaque mois.` : `À rendre au plus tard le ${dateLongue(d.dateLimite)}.`,
        action: "Voir le départ", href: `/locations/${d.bailId}#depart` });
    }
  }
  if (etat.revisions) {
    taches.push({ code: "revisions", ton: "info",
      titre: etat.revisions > SEUIL_REGROUPEMENT ? `${etat.revisions} révisions à faire` : etat.revisions > 1 ? `${etat.revisions} loyers à réviser` : "Un loyer à réviser",
      detail: "La date anniversaire est passée : le calcul avec l'indice de référence des loyers est prêt.",
      action: "Voir les révisions", href: "/revisions" });
  }
  const assurances = etat.assurances ?? [];
  if (assurances.length > SEUIL_REGROUPEMENT) {
    const aDemander = assurances.filter((a) => a.expiree).length;
    taches.push({ code: "assurances", ton: aDemander ? "alerte" : "info", etiquette: aDemander ? "À demander" : "Bientôt",
      titre: `${assurances.length} attestations d'assurance à demander ou à renouveler`,
      detail: "Le locataire doit justifier de son assurance habitation chaque année, à votre demande.",
      action: "Voir les assurances", href: "/assurances" });
  } else {
    for (const a of assurances) {
      taches.push({ code: `assurance_${a.bailId}`, ton: a.expiree ? "alerte" : "info", etiquette: a.expiree ? "À demander" : "Bientôt",
        titre: a.titre, detail: "Le locataire doit justifier de son assurance habitation chaque année, à votre demande.",
        action: "Voir l'assurance", href: `/locations/${a.bailId}#assurance` });
    }
  }

  // 2. Les loyers en retard : UNE carte ; la liste détaillée (tri, filtre) est dans la page « Retards ».
  const retards = etat.retards ?? [];
  if (retards.length) {
    const total = totalRetards(retards);
    const seul = retards.length === 1 ? retards[0] : null;
    const ancien = retards.map((r) => r.depuis).filter((d): d is string => Boolean(d)).sort()[0];
    taches.push({ code: "retards", ton: "bloquant", etiquette: "En retard",
      titre: `${pluriel(total.locataires, "locataire")} en retard, ${euros(total.resteCents)} à recevoir`,
      detail: seul
        ? `${seul.locataire} : ${pluriel(seul.echeances, "loyer")} impayé${seul.echeances > 1 ? "s" : ""} pour ${seul.logement}.`
        : `${pluriel(total.echeances, "loyer")} impayé${total.echeances > 1 ? "s" : ""}${ancien ? `, le plus ancien dû depuis le ${dateLongue(ancien)}` : ""}.`,
      action: seul ? "Voir la location" : "Voir la liste des retards", href: seul ? `/locations/${seul.bailId}` : "/retards" });
  }

  // 3. Le reste.
  if (etat.demandesLocataires) {
    taches.push({ code: "demandes_locataires", ton: "alerte", etiquette: "Locataire",
      titre: etat.demandesLocataires > 1 ? `${etat.demandesLocataires} demandes de réparation de vos locataires` : "Une demande de réparation de votre locataire",
      detail: "Acceptez-la pour la planifier dans vos travaux, ou refusez-la : le locataire voit la suite donnée.", action: "Voir les demandes", href: "/travaux?etat=demande" });
  }
  for (const b of etat.banques ?? []) {
    taches.push({ code: `banque_${b.nom}`, ton: b.jours <= 0 ? "bloquant" : "alerte", etiquette: b.jours <= 0 ? "Expirée" : "À renouveler",
      titre: b.jours <= 0 ? `L'autorisation de ${b.nom} a expiré` : `L'autorisation de ${b.nom} expire dans ${b.jours} jour${b.jours > 1 ? "s" : ""}`,
      detail: "Sans elle, vos virements reçus ne sont plus lus automatiquement. Le renouvellement prend une minute sur le site de votre banque.", action: "Renouveler", href: "/rapprochement#synchro" });
  }
  if (etat.documentsRefuses) {
    taches.push({ code: "liaison_refus", ton: "alerte", titre: `${etat.documentsRefuses} document${etat.documentsRefuses > 1 ? "s" : ""} de Signabail ou Constatio n'${etat.documentsRefuses > 1 ? "ont" : "a"} pas pu être enregistré${etat.documentsRefuses > 1 ? "s" : ""}`,
      detail: "Le plus souvent, votre espace de documents est plein. Libérez de la place : les prochains documents arriveront normalement.", action: "Voir", href: "/parametres#liaison" });
  }
  if (etat.bailleurAConfigurer) {
    taches.push({ code: "adresse_bailleur", ton: "alerte", titre: "Renseignez votre adresse de bailleur",
      detail: "Une quittance doit identifier celui qui la délivre : votre nom et votre adresse figurent en en-tête.", action: "Compléter", href: "/parametres#bailleur" });
  }
  if (etat.paiementAConfigurer) {
    taches.push({ code: "coordonnees_paiement", ton: "alerte", titre: "Indiquez où vos locataires paient",
      detail: "Sans votre IBAN, ils ne savent pas où virer le loyer : il figure sur l'avis d'échéance et dans leur espace.", action: "Renseigner mon compte", href: "/parametres#paiement" });
  }
  const rappels = etat.rappels ?? [];
  if (rappels.length > SEUIL_REGROUPEMENT) {
    const enRetard = rappels.filter((r) => r.jours < 0).length;
    taches.push({ code: "rappels", ton: plusUrgent(rappels.map((r) => (r.jours < 0 ? "bloquant" : r.jours <= 2 ? "alerte" : "info"))), etiquette: enRetard ? "En retard" : undefined,
      titre: `${rappels.length} tâches à faire ou à venir`,
      detail: enRetard ? `${pluriel(enRetard, "tâche est", "tâches sont")} en retard.` : "Elles sont à faire dans les prochains jours.",
      action: "Voir mes tâches", href: "/taches" });
  } else {
    for (const r of rappels) {
      taches.push({ code: `rappel_${r.id}`, ton: r.jours < 0 ? "bloquant" : r.jours <= 2 ? "alerte" : "info", etiquette: r.jours < 0 ? "En retard" : undefined,
        titre: r.titre, detail: r.jours < 0 ? `Prévue il y a ${-r.jours} jour${-r.jours > 1 ? "s" : ""}.` : r.jours === 0 ? "À faire aujourd'hui." : r.jours === 1 ? "À faire demain." : `À faire dans ${r.jours} jours.`,
        action: "Voir mes tâches", href: "/taches" });
    }
  }
  if (etat.lotsReels === 0) {
    taches.push({ code: "premier_lot", ton: "info", titre: "Ajoutez votre premier logement",
      detail: "Une désignation et une adresse suffisent pour commencer.", action: "Ajouter un logement", href: "/biens#ajouter" });
  }
  if (etat.lotsExemple > 0) {
    taches.push({ code: "exemple", ton: "info", titre: "Des données d'exemple sont chargées",
      detail: "Elles ne comptent pas dans votre offre. Supprimez-les quand vous n'en avez plus besoin.",
      action: "Voir mes biens", href: "/biens" });
  }
  if (etat.lotsReels > 0 && etatQuota(etat.quota).atteint) {
    taches.push({ code: "limite", ton: "info", titre: "Vous utilisez tous les lots de votre offre",
      detail: "Pour ajouter un logement, passez à l'offre supérieure.", action: "Voir les offres", href: "/abonnement" });
  }
  return taches;
}
