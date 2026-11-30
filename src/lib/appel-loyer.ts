// Appel de loyer : le document qui dit au locataire ce qu'il doit payer le mois suivant, avec l'aide au logement (CAF ou MSA) prévisionnelle.
// Il part le 25 avec la quittance du mois, dans le même PDF. L'aide retenue est le dernier montant connu : elle est prévisionnelle, et l'écart
// éventuel se règle le mois suivant. Tous les montants sont en centimes entiers.
// L'appel tient compte de ce qui est déjà réglé pour le mois appelé (paiement d'avance, trop-perçu des mois précédents imputé) : il ne réclame jamais deux fois.
import { euros } from "./argent";
import { dateLongue, periodeLisible } from "./dates";
import type { ContenuPdf } from "./quittance-pdf";

export type AideLogement = { organisme: "caf" | "msa"; cents: number };

export type DonneesAppel = {
  bailleur: { nom: string; adresse: string };
  periodeDebut: string; periodeFin: string; dateEcheance: string;
  loyerCents: number; chargesCents: number; modeCharges?: "provision" | "forfait";
  aide: AideLogement | null;
  /** Ce qui reste dû sur les échéances précédentes (échues et non réglées), en centimes. Les loyers repris à l'entrée du bail n'y figurent jamais :
      c'est le « en retard (échu) » du solde de la location (solde-location.ts), moins l'échéance appelée elle-même. */
  arrieresCents: number;
  /** Déjà reçu pour le mois appelé (tous payeurs confondus), en centimes. */
  dejaRegleCents?: number;
  /** Dans ce déjà reçu, la part versée par l'organisme d'aide : elle n'est pas déduite une seconde fois au titre de l'aide prévue. */
  dejaAideCents?: number;
  /** Trop-perçu conservé, qui dépasse tous les loyers déjà appelés : il viendra en déduction des prochains. */
  avanceCents?: number;
  paiement: { titulaire: string; iban: string; banque?: string | null } | null;
  reference: string; faitLe: string;
};

export type Appel = ContenuPdf & { nomFichier: string; aPayerCents: number; aideRetenueCents: number };

const iban = (v: string) => v.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();

/**
 * Ce que le locataire doit payer pour le mois appelé : échéance, moins ce qui est déjà réglé, moins l'aide prévue qui n'est pas encore arrivée ; jamais négatif.
 * (Hors arriérés, qui s'ajoutent ensuite.)
 */
export function montantsAppel(d: { loyerCents: number; chargesCents: number; aideCents: number; dejaRegleCents?: number; dejaAideCents?: number }) {
  const total = d.loyerCents + d.chargesCents;
  const dejaRegle = Math.min(Math.max(0, d.dejaRegleCents ?? 0), total);
  const dejaAide = Math.min(Math.max(0, d.dejaAideCents ?? 0), dejaRegle);
  // L'aide ne peut pas dépasser le loyer appelé ; la part déjà versée par l'organisme n'est pas comptée deux fois.
  const aide = Math.max(0, Math.min(Math.max(0, d.aideCents), total) - dejaAide);
  const aPayer = Math.max(0, total - dejaRegle - aide);
  return { total, dejaRegleCents: dejaRegle, aideCents: aide, aPayerCents: aPayer, entierementRegle: total > 0 && dejaRegle >= total };
}

export function composerAppelLoyer(d: DonneesAppel): Appel {
  const m = montantsAppel({ loyerCents: d.loyerCents, chargesCents: d.chargesCents, aideCents: d.aide?.cents ?? 0, dejaRegleCents: d.dejaRegleCents, dejaAideCents: d.dejaAideCents });
  const { total, aideCents: aide, dejaRegleCents: dejaRegle } = m;
  const arrieres = Math.max(0, d.arrieresCents);
  const aPayer = m.aPayerCents + arrieres;
  const periode = periodeLisible(d.periodeDebut, d.periodeFin);
  const paragraphes = [`${d.bailleur.nom} vous informe du montant à régler pour ${periode}. Il est dû le ${dateLongue(d.dateEcheance)}.`];
  if (dejaRegle > 0) {
    paragraphes.push(m.entierementRegle
      ? `Cette période est déjà entièrement réglée (${euros(dejaRegle)} reçus) : il n'y a rien à payer pour elle.`
      : `${euros(dejaRegle)} ont déjà été reçus pour cette période : ils sont déduits du montant à régler.`);
  }
  if (aide > 0 && d.aide) {
    paragraphes.push(`Aide au logement : l'organisme d'aide au logement verse directement au bailleur une aide dont le montant prévisionnel est de ${euros(aide)}, reprise du dernier versement connu. Ce montant peut changer : si l'aide réellement versée est différente, l'écart est régularisé le mois suivant.`);
  }
  if (arrieres > 0) paragraphes.push(`Reste dû sur les échéances précédentes : ${euros(arrieres)}. Il s'ajoute au montant de ${periode} : le total à payer est de ${euros(aPayer)}.`);
  if ((d.avanceCents ?? 0) > 0) paragraphes.push(`Vous avez versé ${euros(d.avanceCents!)} de plus que les loyers appelés à ce jour : cette avance reste à votre crédit et sera déduite des prochains loyers.`);
  if (d.paiement && aPayer > 0) paragraphes.push(`Règlement par virement à ${d.paiement.titulaire}${d.paiement.banque ? ` (${d.paiement.banque})` : ""}, IBAN ${iban(d.paiement.iban)}, en indiquant : ${d.reference}.`);
  const lignes: [string, string][] = [["Loyer", euros(d.loyerCents)]];
  if (d.chargesCents > 0) lignes.push([d.modeCharges === "forfait" ? "Forfait de charges" : "Provision pour charges", euros(d.chargesCents)]);
  lignes.push(["Total de l'échéance", euros(total)]);
  if (dejaRegle > 0) lignes.push(["Déjà réglé pour cette période", `− ${euros(dejaRegle)}`]);
  if (aide > 0 && d.aide) lignes.push(["Aide au logement prévisionnelle", `− ${euros(aide)}`]);
  // Avec un arriéré : le montant du mois, le reste dû sur les échéances précédentes, puis le total à payer.
  if (arrieres > 0) {
    lignes.push(["Montant du mois à payer", euros(m.aPayerCents)]);
    lignes.push(["Reste dû sur les échéances précédentes", euros(arrieres)]);
  }
  if ((d.avanceCents ?? 0) > 0) lignes.push(["Avance à votre crédit", euros(d.avanceCents!)]);
  lignes.push([arrieres > 0 ? "Total à payer" : m.entierementRegle ? "Montant à payer : période déjà réglée" : "Montant prévisionnel à payer par vous", euros(aPayer)]);
  return { titre: `Appel de loyer, ${periode}`, paragraphes, lignes, mention: `Établi le ${dateLongue(d.faitLe)}.`, nomFichier: `appel-loyer-${d.periodeDebut.slice(0, 7)}.pdf`, aPayerCents: aPayer, aideRetenueCents: aide };
}
