// Appel de loyer : le document qui dit au locataire ce qu'il doit payer le mois suivant, avec l'aide au logement (CAF ou MSA) prévisionnelle.
// Il part le 25 avec la quittance du mois, dans le même PDF. L'aide retenue est le dernier montant connu : elle est prévisionnelle, et l'écart
// éventuel se règle le mois suivant. Tous les montants sont en centimes entiers.
import { euros } from "./argent";
import { dateLongue, periodeLisible } from "./dates";
import type { ContenuPdf } from "./quittance-pdf";

export type AideLogement = { organisme: "caf" | "msa"; cents: number };

export type DonneesAppel = {
  bailleur: { nom: string; adresse: string };
  periodeDebut: string; periodeFin: string; dateEcheance: string;
  loyerCents: number; chargesCents: number; modeCharges?: "provision" | "forfait";
  aide: AideLogement | null;
  /** Ce qui reste dû sur les mois déjà échus (loyers non réglés), en centimes. */
  arrieresCents: number;
  paiement: { titulaire: string; iban: string; banque?: string | null } | null;
  reference: string; faitLe: string;
};

export type Appel = ContenuPdf & { nomFichier: string; aPayerCents: number; aideRetenueCents: number };

const ORGANISME = { caf: "la CAF", msa: "la MSA" } as const;
const iban = (v: string) => v.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();

export function composerAppelLoyer(d: DonneesAppel): Appel {
  const total = d.loyerCents + d.chargesCents;
  // L'aide ne peut pas dépasser le loyer appelé.
  const aide = d.aide && d.aide.cents > 0 ? Math.min(d.aide.cents, total) : 0;
  const aPayer = total - aide + Math.max(0, d.arrieresCents);
  const periode = periodeLisible(d.periodeDebut, d.periodeFin);
  const paragraphes = [`${d.bailleur.nom} vous informe du montant à régler pour ${periode}. Il est dû le ${dateLongue(d.dateEcheance)}.`];
  if (aide > 0 && d.aide) {
    paragraphes.push(`Aide au logement : ${ORGANISME[d.aide.organisme]} verse directement au bailleur une aide dont le montant prévisionnel est de ${euros(aide)}, reprise du dernier versement connu. Ce montant peut changer : si l'aide réellement versée est différente, l'écart est régularisé le mois suivant.`);
  }
  if (d.arrieresCents > 0) paragraphes.push(`Un solde de ${euros(d.arrieresCents)} reste dû sur les mois précédents. Il est ajouté au montant à régler.`);
  if (d.paiement) paragraphes.push(`Règlement par virement à ${d.paiement.titulaire}${d.paiement.banque ? ` (${d.paiement.banque})` : ""}, IBAN ${iban(d.paiement.iban)}, en indiquant : ${d.reference}.`);
  const lignes: [string, string][] = [["Loyer", euros(d.loyerCents)]];
  if (d.chargesCents > 0) lignes.push([d.modeCharges === "forfait" ? "Forfait de charges" : "Provision pour charges", euros(d.chargesCents)]);
  lignes.push(["Total de l'échéance", euros(total)]);
  if (aide > 0) lignes.push([`Aide au logement prévisionnelle (${d.aide!.organisme.toUpperCase()})`, `− ${euros(aide)}`]);
  if (d.arrieresCents > 0) lignes.push(["Solde dû des mois précédents", euros(d.arrieresCents)]);
  lignes.push(["Montant prévisionnel à payer par vous", euros(aPayer)]);
  return { titre: `Appel de loyer, ${periode}`, paragraphes, lignes, mention: `Établi le ${dateLongue(d.faitLe)}.`, nomFichier: `appel-loyer-${d.periodeDebut.slice(0, 7)}.pdf`, aPayerCents: aPayer, aideRetenueCents: aide };
}
