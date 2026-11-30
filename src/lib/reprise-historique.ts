// Reprise de l'historique d'un bail en cours : « le locataire est à jour jusqu'au mois M, il doit (ou a d'avance) X € à cette date ».
// Fonctions de lecture de la saisie et de rédaction du récapitulatif, sans accès à la base (elles se testent seules).
// Les règles elles-mêmes (qui est repris, qu'est-ce qui est écrit au grand livre) vivent dans la base : migration 70.
import { euros } from "./argent";
import { dateLongue, moisAnnee } from "./dates";
import { versCentimes } from "./saisie";

/** Limite du solde de reprise, en centimes (la base la contrôle aussi) : 999 999,99 €. */
export const SOLDE_REPRISE_MAX_CENTS = 99_999_999;

/** « 2026-11-30 » → « 2026-10 » : le mois précédent, proposé par défaut. */
export function moisPrecedent(aujourdhui: string): string {
  const [a, m] = aujourdhui.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 2, 1));
  return d.toISOString().slice(0, 7);
}

/** Lit un mois saisi (« 2026-10 » d'un champ mois, ou une date complète) : « AAAA-MM-01 ». Null s'il est illisible ou dans le futur. */
export function lireMoisReprise(saisie: string, aujourdhui: string): string | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/.exec(saisie.trim());
  if (!m) return null;
  const mois = `${m[1]}-${m[2]}`;
  if (mois > aujourdhui.slice(0, 7)) return null;
  return `${mois}-01`;
}

export type SoldeLu = { cents: number } | { erreur: string };

/** Lit le solde de reprise saisi en euros : vide = 0 ; « -250 » ou « −250,50 » = une avance du locataire. */
export function lireSoldeReprise(saisie: string): SoldeLu {
  const t = saisie.trim();
  if (t === "") return { cents: 0 };
  const negatif = /^[-−–]/.test(t);
  const cents = versCentimes(negatif ? t.slice(1) : t);
  if (cents === null) return { erreur: "Le solde de reprise n'est pas un montant lisible. Exemple : 350 ou -120,50 (avance du locataire)." };
  if (cents > SOLDE_REPRISE_MAX_CENTS) return { erreur: "Le solde de reprise doit rester inférieur à un million d'euros." };
  return { cents: negatif ? -cents : cents };
}

/** Le dernier jour du mois d'une date « AAAA-MM-JJ ». */
export function finDeMois(iso: string): string {
  const [a, m] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

/** « Solde de reprise au 31 octobre 2026 ». */
export const libelleSoldeReprise = (dateIso: string) => `Solde de reprise au ${dateLongue(dateIso)}`;

/** Ce que dit le solde de reprise : dû, avance ou nul. */
export function phraseSoldeReprise(soldeCents: number, dateIso: string): string {
  if (soldeCents > 0) return `${libelleSoldeReprise(dateIso)} : ${euros(soldeCents)} dus par le locataire.`;
  if (soldeCents < 0) return `${libelleSoldeReprise(dateIso)} : ${euros(-soldeCents)} d'avance du locataire, déduits des prochains loyers.`;
  return `${libelleSoldeReprise(dateIso)} : aucun (le locataire ne doit rien).`;
}

export type RecapReprise = {
  jusquAu: string; nbEcheances: number; totalCents: number; dontEncaisseCents: number; premier: string | null; dernier: string | null;
  repriseActive: boolean; moisValable: boolean;
};

/** Le récapitulatif montré avant confirmation : ce qui sera marqué comme réglé avant la gestion. */
export function phrasesRecap(r: RecapReprise, soldeCents: number, aujourdhui: string): string[] {
  const l: string[] = [];
  if (r.nbEcheances === 0) l.push("Aucun loyer de cette location ne précède cette date : seul le solde de reprise sera enregistré.");
  else {
    const periode = r.premier && r.dernier ? `, de ${moisAnnee(r.premier)} à ${moisAnnee(r.dernier)}` : "";
    l.push(`${r.nbEcheances} loyer${r.nbEcheances > 1 ? "s" : ""} seront déclarés réglés avant la gestion${periode}, pour ${euros(r.totalCents)} en tout.`);
    l.push("Ils ne compteront ni en retard, ni en encaissements, ni dans les honoraires, les comptes rendus de gestion ou les rapports fiscaux ; aucune relance ne partira pour eux.");
    if (r.dontEncaisseCents > 0) l.push(`Attention : ${euros(r.dontEncaisseCents)} déjà encaissés dans Quittancio étaient imputés sur ces loyers. Ces paiements sont conservés et s'imputeront sur les loyers suivants.`);
  }
  l.push(phraseSoldeReprise(soldeCents, r.jusquAu < aujourdhui ? r.jusquAu : aujourdhui));
  l.push("Vous pourrez annuler cette déclaration : les loyers reviendront tels qu'ils étaient (sauf si une période comptable a été clôturée entre-temps).");
  return l;
}
