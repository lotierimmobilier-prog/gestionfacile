// Comptes rendus de gestion en lot : le récapitulatif de la génération, et l'envoi aux propriétaires.
// Ce fichier ne touche ni la base ni le réseau : l'envoi réel et la trace lui sont passés (testable sans e-mail ni base).
import { adresseValable } from "./courriel";

export type LigneLot = { mandat_id: string; numero: number; proprietaire: string };
export type ResultatGeneration = {
  generes: (LigneLot & { crg_id: string; crg_numero: number })[];
  deja: (LigneLot & { crg_numero: number })[];
  sans_mouvement: LigneLot[];
  echecs: (LigneLot & { message: string })[];
};

/** Un compte rendu validé qui attend d'être remis au propriétaire. */
export type CrgAEnvoyer = {
  crgId: string; numero: number; proprietaire: string; email: string | null;
  /** Dernier état connu : « sans_adresse » n'est pas tracé une seconde fois. */
  statutEnvoi: "a_envoyer" | "echec" | "sans_adresse";
  /** Le propriétaire a un lien actif : le compte rendu est déjà dans son espace. */
  espaceActif: boolean;
};
export type EtatTrace = "envoye" | "echec" | "sans_adresse";
export type BilanEnvoi = {
  envoyes: number; sansAdresse: number; echecs: number;
  /** Prêts à partir mais non partis parce que l'envoi d'e-mails n'est pas activé : ils restent « à envoyer ». */
  nonConfigure: number;
  /** Au-delà de la limite d'un passage : à envoyer au prochain clic. */
  restants: number;
  /** Envoyés ou sans adresse dont le propriétaire a aussi le compte rendu dans son espace. */
  deposes: number;
  /** Traces qui n'ont pas pu être écrites (le message est parti, mais l'état n'est pas noté). */
  tracesManquantes: number;
};

/** Nombre de comptes rendus traités par passage : un envoi réel dure quelques secondes, le serveur ne doit pas attendre des minutes. */
export const LIMITE_ENVOIS_PAR_PASSAGE = 30;

/**
 * Remet les comptes rendus aux propriétaires, dans l'ordre. Règles :
 *  - une adresse absente ou invalide : « sans adresse », tracé une fois, aucun envoi ;
 *  - envoi d'e-mails non configuré : on s'arrête, RIEN n'est tracé comme envoyé, les comptes rendus restent « à envoyer » ;
 *  - un échec d'un propriétaire (refus du serveur, exception) est tracé et n'arrête pas les suivants ;
 *  - jamais plus de `limite` comptes rendus par passage ; le reste est annoncé.
 */
export async function envoyerParLot(
  items: CrgAEnvoyer[],
  envoyer: (c: CrgAEnvoyer & { email: string }) => Promise<{ reussi: boolean; nonConfigure?: boolean }>,
  tracer: (c: CrgAEnvoyer, etat: EtatTrace) => Promise<void>,
  limite = LIMITE_ENVOIS_PAR_PASSAGE,
): Promise<BilanEnvoi> {
  const bilan: BilanEnvoi = { envoyes: 0, sansAdresse: 0, echecs: 0, nonConfigure: 0, restants: 0, deposes: 0, tracesManquantes: 0 };
  const traiter = items.slice(0, Math.max(0, limite));
  bilan.restants = items.length - traiter.length;
  const noter = async (c: CrgAEnvoyer, etat: EtatTrace) => {
    try { await tracer(c, etat); } catch (e) { bilan.tracesManquantes++; console.error("trace d'envoi du compte rendu", (e as Error).message); }
  };
  const avecAdresse: (CrgAEnvoyer & { email: string })[] = [];
  for (const c of traiter) {
    const a = (c.email ?? "").trim().toLowerCase();
    if (a && adresseValable(a)) { avecAdresse.push({ ...c, email: a }); continue; }
    bilan.sansAdresse++;
    if (c.espaceActif) bilan.deposes++;
    if (c.statutEnvoi !== "sans_adresse") await noter(c, "sans_adresse");
  }
  for (let i = 0; i < avecAdresse.length; i++) {
    const c = avecAdresse[i];
    let issue: { reussi: boolean; nonConfigure?: boolean };
    try { issue = await envoyer(c); } catch (e) { console.error("envoi du compte rendu", (e as Error).message); issue = { reussi: false }; }
    if (issue.nonConfigure) { bilan.nonConfigure = avecAdresse.length - i; break; }
    if (issue.reussi) { bilan.envoyes++; if (c.espaceActif) bilan.deposes++; await noter(c, "envoye"); }
    else { bilan.echecs++; await noter(c, "echec"); }
  }
  return bilan;
}

const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

/**
 * Le récapitulatif annoncé à l'agence : « X générés, Y envoyés, Z sans adresse, W en échec », suivi de ce qui mérite d'être su.
 * Les échecs comptent ceux de la génération et ceux de l'envoi.
 */
export function recapitulatifLot(g: ResultatGeneration | null, e: BilanEnvoi | null, envoiDemande: boolean): string {
  const generes = g?.generes.length ?? 0;
  const echecs = (g?.echecs.length ?? 0) + (e?.echecs ?? 0);
  const phrases = [`${pluriel(generes, "généré", "générés")}, ${pluriel(e?.envoyes ?? 0, "envoyé", "envoyés")}, ${e?.sansAdresse ?? 0} sans adresse, ${echecs} en échec.`];
  if (g?.deja.length) phrases.push(`${pluriel(g.deja.length, "compte rendu déjà établi pour cette période (ignoré, aucun doublon)", "comptes rendus déjà établis pour cette période (ignorés, aucun doublon)")}.`);
  if (g?.sans_mouvement.length) phrases.push(`${pluriel(g.sans_mouvement.length, "mandat sans mouvement sur la période (non généré)", "mandats sans mouvement sur la période (non générés)")}.`);
  for (const f of g?.echecs ?? []) phrases.push(`Mandat n° ${f.numero}, ${f.proprietaire} : ${f.message}`);
  if (e?.nonConfigure) phrases.push(`L'envoi d'e-mails n'est pas encore activé sur ce site : ${pluriel(e.nonConfigure, "compte rendu reste", "comptes rendus restent")} « à envoyer ». ${e.nonConfigure > 1 ? "Ils sont" : "Il est"} bien généré${e.nonConfigure > 1 ? "s" : ""} : téléchargez-${e.nonConfigure > 1 ? "les" : "le"} en PDF ou transmettez-${e.nonConfigure > 1 ? "les" : "le"} depuis votre messagerie.`);
  else if (envoiDemande && e && !e.envoyes && !e.sansAdresse && !e.echecs && !e.restants) phrases.push("Aucun compte rendu à envoyer.");
  if (e?.restants) phrases.push(`${pluriel(e.restants, "compte rendu reste", "comptes rendus restent")} à envoyer : relancez l'envoi pour continuer.`);
  if (e?.deposes) phrases.push(`${pluriel(e.deposes, "propriétaire retrouve", "propriétaires retrouvent")} aussi son compte rendu dans son espace en ligne.`);
  if (e?.sansAdresse) phrases.push("Les propriétaires sans adresse e-mail restent « à envoyer » : renseignez leur adresse, ou transmettez-leur le PDF.");
  if (e?.tracesManquantes) phrases.push(`${pluriel(e.tracesManquantes, "envoi n'a pas pu être noté", "envois n'ont pas pu être notés")} dans le suivi : vérifiez la liste ci-dessous avant de relancer.`);
  return phrases.join(" ");
}

/** Deux périodes (bornes comprises) se chevauchent-elles ? Une période déjà couverte par un compte rendu valide n'est jamais régénérée. */
export const periodesSeChevauchent = (a: { debut: string; fin: string }, b: { debut: string; fin: string }) => a.debut <= b.fin && b.debut <= a.fin;

/** Le dernier jour du mois précédent et son premier jour : la période proposée par défaut (dates ISO, calcul sur la chaîne). */
export function moisPrecedent(jour: string): [string, string] {
  const [a, m] = jour.split("-").map(Number);
  const an = m === 1 ? a - 1 : a, mois = m === 1 ? 12 : m - 1;
  const dernier = new Date(Date.UTC(an, mois, 0)).getUTCDate();
  const p = (n: number) => String(n).padStart(2, "0");
  return [`${an}-${p(mois)}-01`, `${an}-${p(mois)}-${p(dernier)}`];
}
