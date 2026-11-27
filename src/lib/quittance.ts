// Quittance ou reçu : le document remis au locataire pour une échéance.
// Règle (loi du 6 juillet 1989, art. 21) : la quittance porte le détail des sommes versées en
// distinguant le loyer et les charges ; en cas de paiement partiel, le bailleur délivre un reçu.
import { euros } from "./argent";
import { dateLongue, periodeLisible } from "./dates";

export type DonneesQuittance = {
  bailleur: { nom: string; adresse: string };
  locataire: string; logement: string;
  periodeDebut: string; periodeFin: string;
  loyerCents: number; chargesCents: number; payeCents: number;
  statut: string; modeCharges?: "provision" | "forfait"; faitLe: string;
};

export type Quittance = { titre: string; texte: string; lignes: [string, string][]; mention: string; nomFichier: string };

/** « de novembre 2026 », « d'octobre 2026 », ou la période telle quelle si le mois est partiel. */
const dePeriode = (periode: string) => (periode.startsWith("du ") ? periode : /^[aoAO]/.test(periode) ? `d'${periode}` : `de ${periode}`);

export function composerQuittance(d: DonneesQuittance): Quittance {
  if (d.payeCents <= 0) throw new Error("Aucune somme reçue pour cette échéance : pas de document à délivrer.");
  const periode = periodeLisible(d.periodeDebut, d.periodeFin);
  const total = d.loyerCents + d.chargesCents;
  const detail: [string, string][] = [["Loyer", euros(d.loyerCents)]];
  if (d.chargesCents > 0) detail.push([d.modeCharges === "forfait" ? "Forfait de charges" : "Provision pour charges", euros(d.chargesCents)]);
  detail.push(["Total", euros(total)]);
  const mois = d.periodeDebut.slice(0, 7);

  if (d.statut === "paye") {
    return {
      titre: "Quittance de loyer",
      texte: `${d.bailleur.nom}, bailleur du logement situé ${d.logement}, déclare avoir reçu de ${d.locataire} la somme de ${euros(total)} `
        + `au titre du loyer et des charges pour la période ${dePeriode(periode)}, et lui en donne quittance, sous réserve de tous ses droits.`,
      lignes: detail,
      mention: `Fait le ${dateLongue(d.faitLe)}.`,
      nomFichier: `quittance-${mois}.pdf`,
    };
  }
  return {
    titre: "Reçu de paiement",
    texte: `${d.bailleur.nom}, bailleur du logement situé ${d.logement}, déclare avoir reçu de ${d.locataire} la somme de ${euros(d.payeCents)} `
      + `à valoir sur le loyer et les charges de la période ${dePeriode(periode)}. Ce reçu ne vaut pas quittance : il reste ${euros(total - d.payeCents)} à régler.`,
    lignes: [...detail, ["Somme reçue", euros(d.payeCents)], ["Reste dû", euros(total - d.payeCents)]],
    mention: `Fait le ${dateLongue(d.faitLe)}.`,
    nomFichier: `recu-${mois}.pdf`,
  };
}
