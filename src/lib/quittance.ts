// Quittance ou reçu : le document remis au locataire pour une échéance.
// Règle (loi du 6 juillet 1989, art. 21) : la quittance porte le détail des sommes versées en
// distinguant le loyer et les charges ; en cas de paiement partiel, le bailleur délivre un reçu.
// Quand une partie de la somme est versée par l'organisme d'aide au logement (CAF ou MSA), elle est distinguée de celle du locataire.
import { euros } from "./argent";
import { dateLongue, dePeriode, periodeLisible } from "./dates";

export type DonneesQuittance = {
  bailleur: { nom: string; adresse: string };
  locataire: string; logement: string;
  periodeDebut: string; periodeFin: string;
  loyerCents: number; chargesCents: number; payeCents: number;
  statut: string; modeCharges?: "provision" | "forfait"; faitLe: string;
  /** Part de la somme reçue qui a été versée par l'organisme d'aide au logement (CAF ou MSA), en centimes ; le reste vient du locataire. */
  aideCents?: number; aideOrganisme?: "caf" | "msa" | null;
};

export type Quittance = { titre: string; texte: string; lignes: [string, string][]; mention: string; nomFichier: string };

export function composerQuittance(d: DonneesQuittance): Quittance {
  if (d.payeCents <= 0) throw new Error("Aucune somme reçue pour cette échéance : pas de document à délivrer.");
  const periode = periodeLisible(d.periodeDebut, d.periodeFin);
  const total = d.loyerCents + d.chargesCents;
  // Loyer hors charges (HC), charges, puis le total charges comprises (CC). Sans charges, le loyer est le total.
  const detail: [string, string][] = d.chargesCents > 0
    ? [["Loyer hors charges (HC)", euros(d.loyerCents)], [d.modeCharges === "forfait" ? "Forfait de charges" : "Provision pour charges", euros(d.chargesCents)],
       ["Total charges comprises (CC)", euros(total)]]
    : [["Loyer", euros(d.loyerCents)], ["Total", euros(total)]];
  const mois = d.periodeDebut.slice(0, 7);

  // La part de l'aide ne dépasse jamais la somme reçue ; sans aide, le texte reste celui d'origine.
  const recu = d.statut === "paye" ? total : d.payeCents;
  const aide = Math.min(Math.max(0, d.aideCents ?? 0), recu);
  const partLocataire = recu - aide;
  const ventilation: [string, string][] = aide > 0
    ? [["Versé par le locataire", euros(partLocataire)], ["Versé au titre de l'aide au logement", euros(aide)]] : [];
  const dont = aide > 0
    ? `, dont ${partLocataire > 0 ? `${euros(partLocataire)} versés par ${d.locataire} et ` : ""}${euros(aide)} versés au titre de l'aide au logement` : "";
  const de = aide > 0 ? `${d.locataire} et de l'organisme d'aide au logement` : d.locataire;

  if (d.statut === "paye") {
    return {
      titre: "Quittance de loyer",
      texte: `${d.bailleur.nom}, bailleur du logement situé ${d.logement}, déclare avoir reçu de ${de} la somme de ${euros(total)} `
        + `au titre du loyer et des charges pour la période ${dePeriode(periode)}${dont}, et ${aide > 0 ? `en donne quittance à ${d.locataire}` : "lui en donne quittance"}, sous réserve de tous ses droits.`,
      lignes: [...detail, ...ventilation],
      mention: `Fait le ${dateLongue(d.faitLe)}.`,
      nomFichier: `quittance-${mois}.pdf`,
    };
  }
  return {
    titre: "Reçu de paiement",
    texte: `${d.bailleur.nom}, bailleur du logement situé ${d.logement}, déclare avoir reçu de ${de} la somme de ${euros(d.payeCents)} `
      + `à valoir sur le loyer et les charges de la période ${dePeriode(periode)}${dont}. Ce reçu ne vaut pas quittance : il reste ${euros(total - d.payeCents)} à régler.`,
    lignes: [...detail, ["Somme reçue", euros(d.payeCents)], ...ventilation, ["Reste dû", euros(total - d.payeCents)]],
    mention: `Fait le ${dateLongue(d.faitLe)}.`,
    nomFichier: `recu-${mois}.pdf`,
  };
}
