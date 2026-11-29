// Lecture des comptes par open banking (DSP2) via Enable Banking, comme dans Collab (enable-banking.ts).
// Ce fichier ne contient que des règles PURES (signature du jeton, lecture des réponses, calendrier du consentement) :
// les appels réseau sont dans open-banking-api.ts. Les montants se lisent en centimes entiers.
import { createSign } from "node:crypto";
import type { LigneReleve } from "./releve";
import { lireMontant } from "./releve";

export const CONSENTEMENT_JOURS = 90;           // durée du consentement DSP2, à renouveler ensuite
export const RAPPEL_JOURS = 14;                 // on prévient le bailleur quand il reste moins de 14 jours
export const PREMIERE_SYNCHRO_JOURS = 90;       // ce que l'on remonte au premier passage
export const CHEVAUCHEMENT_JOURS = 3;           // on relit les derniers jours : le dédoublonnage évite les doublons

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Jeton signé (RS256, une heure) avec la clé privée de l'application : c'est le « Bearer » de tous les appels. */
export function construireJwt(appId: string, clePriveePem: string, maintenantS = Math.floor(Date.now() / 1000)): string {
  const entete = b64url(JSON.stringify({ typ: "JWT", alg: "RS256", kid: appId }));
  const corps = b64url(JSON.stringify({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: maintenantS, exp: maintenantS + 3600 }));
  const signature = createSign("RSA-SHA256").update(`${entete}.${corps}`).sign(clePriveePem);
  return `${entete}.${corps}.${b64url(signature)}`;
}

/** La clé privée peut arriver avec des « \n » littéraux (variable d'environnement sur une ligne). */
export const normaliserPem = (brut: string) => brut.trim().replace(/\\n/g, "\n");

const jour = 86_400_000;
export const echeanceConsentement = (maintenant: Date) => new Date(maintenant.getTime() + CONSENTEMENT_JOURS * jour);
export const joursRestants = (jusquAu: string | Date, maintenant: Date) => Math.ceil((new Date(jusquAu).getTime() - maintenant.getTime()) / jour);

/** Date de départ de la lecture : un peu avant la dernière réussite, ou 90 jours en arrière au premier passage. */
export function dateDepartSynchro(derniere: string | Date | null, maintenant: Date): string {
  const t = derniere ? new Date(derniere).getTime() - CHEVAUCHEMENT_JOURS * jour : maintenant.getTime() - PREMIERE_SYNCHRO_JOURS * jour;
  return new Date(t).toISOString().slice(0, 10);
}

/** Choix du type d'utilisateur selon ce que la banque accepte : « business » pour une agence, sinon « personal ». */
export const typeUtilisateur = (psuTypes: string[] | undefined, agence: boolean): "business" | "personal" =>
  agence && psuTypes?.includes("business") ? "business" : "personal";

export type Banque = { nom: string; pays: string; logo: string | null; psuTypes: string[] };
export function lireBanques(json: unknown): Banque[] {
  const liste = (json as { aspsps?: unknown[] } | null)?.aspsps;
  if (!Array.isArray(liste)) return [];
  return liste.flatMap((a) => {
    const o = a as Record<string, unknown>;
    return typeof o.name === "string" && o.name ? [{ nom: o.name, pays: String(o.country ?? "FR"), logo: typeof o.logo === "string" ? o.logo : null, psuTypes: Array.isArray(o.psu_types) ? (o.psu_types as string[]) : [] }] : [];
  }).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

export type CompteBanque = { uid: string; nom: string | null; iban_fin: string | null };
export function lireComptes(json: unknown): CompteBanque[] {
  const brut = (json as { accounts?: unknown[] } | null)?.accounts;
  if (!Array.isArray(brut)) return [];
  const out: CompteBanque[] = [];
  for (const a of brut) {
    if (typeof a === "string") { out.push({ uid: a, nom: null, iban_fin: null }); continue; }
    const o = (a ?? {}) as Record<string, unknown>;
    const uid = String(o.uid ?? o.account_uid ?? "");
    const iban = String((o.account_id as Record<string, unknown> | undefined)?.iban ?? o.iban ?? "").replace(/\s/g, "");
    if (uid) out.push({ uid, nom: typeof o.name === "string" ? o.name.slice(0, 120) : typeof o.product === "string" ? o.product.slice(0, 120) : null, iban_fin: iban.length >= 4 ? iban.slice(-4) : null });
  }
  return out;
}

export type PageOperations = { lignes: LigneReleve[]; suite: string | null; ignorees: number };

/**
 * Les opérations d'une page de réponse : seuls les CRÉDITS comptabilisés (« BOOK ») deviennent des entrées d'argent.
 * Une opération encore en attente (« PDNG ») peut changer ou disparaître : on l'attend. Le libellé reprend le nom du
 * donneur d'ordre et la communication, pour reconnaître le locataire.
 */
export function lireOperations(json: unknown): PageOperations {
  const d = (json ?? {}) as { transactions?: unknown[]; continuation_key?: unknown };
  const lignes: LigneReleve[] = []; let ignorees = 0;
  for (const t of Array.isArray(d.transactions) ? d.transactions : []) {
    const o = (t ?? {}) as Record<string, unknown>;
    if (String(o.credit_debit_indicator ?? "").toUpperCase() !== "CRDT") continue;
    if (o.status !== undefined && String(o.status).toUpperCase() !== "BOOK") continue;
    const cents = lireMontant(String((o.transaction_amount as Record<string, unknown> | undefined)?.amount ?? ""));
    const date = String(o.booking_date ?? o.value_date ?? "").slice(0, 10);
    if (cents === null || cents <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { ignorees++; continue; }
    const rem = Array.isArray(o.remittance_information) ? (o.remittance_information as unknown[]).map(String).join(" ") : "";
    const debiteur = String((o.debtor as Record<string, unknown> | undefined)?.name ?? "");
    lignes.push({ date, libelle: `${debiteur} ${rem}`.replace(/\s+/g, " ").trim().slice(0, 400) || "Virement reçu", montantCents: cents });
  }
  return { lignes, suite: typeof d.continuation_key === "string" && d.continuation_key ? d.continuation_key : null, ignorees };
}

/** Message dit en clair selon l'état d'une connexion (pour l'écran et le tableau de bord). */
export type EtatConnexion = { statut: "en_attente" | "active" | "expiree" | "revoquee"; valide_jusqu_au: string; derniere_erreur: string | null };
export function etatConnexion(c: EtatConnexion, maintenant: Date): { ton: "ok" | "alerte" | "bloquant" | "neutre"; libelle: string; renouveler: boolean } {
  if (c.statut === "revoquee") return { ton: "neutre", libelle: "Déconnectée", renouveler: false };
  if (c.statut === "en_attente") return { ton: "alerte", libelle: "En attente de votre banque", renouveler: false };
  if (c.statut === "expiree" || new Date(c.valide_jusqu_au) <= maintenant) return { ton: "bloquant", libelle: "Autorisation expirée : les opérations ne sont plus lues", renouveler: true };
  const j = joursRestants(c.valide_jusqu_au, maintenant);
  if (j <= RAPPEL_JOURS) return { ton: "alerte", libelle: `Autorisation à renouveler dans ${j} jour${j > 1 ? "s" : ""}`, renouveler: true };
  return { ton: c.derniere_erreur ? "alerte" : "ok", libelle: c.derniere_erreur ? "Dernière lecture en échec" : "Connectée", renouveler: false };
}
