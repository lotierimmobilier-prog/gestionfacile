// Lecture des comptes par open banking (DSP2) via Enable Banking, comme dans Collab (enable-banking.ts).
// Ce fichier ne contient que des règles PURES (signature du jeton, lecture des réponses, calendrier du consentement) :
// les appels réseau sont dans open-banking-api.ts. Les montants se lisent en centimes entiers.
import { createSign } from "node:crypto";
import type { LigneReleve } from "./releve";
import { lireMontant } from "./releve";

// Durée du consentement : fixée par la banque (« maximum_consent_validity », 180 jours pour la plupart).
// Source : documentation d'Enable Banking, FAQ « How long is session validity? ».
export const CONSENTEMENT_MAX_JOURS = 180;
export const CONSENTEMENT_DEFAUT_JOURS = 90;    // si la banque n'indique rien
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

/**
 * Remet une clé privée au format PEM attendu par OpenSSL. Selon l'endroit où elle a été saisie (hébergeur, variable d'environnement), ses retours à la ligne
 * peuvent être devenus des « \n » littéraux, des espaces, ou avoir disparu : on ne garde que l'en-tête, le corps en base64 et le pied, et on remet le corps
 * en lignes de 64 caractères. Un texte qui n'est pas un PEM est rendu tel quel.
 */
export const normaliserPem = (brut: string) => {
  const t = brut.trim().replace(/\\n/g, "\n");
  const m = t.match(/-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/);
  if (!m) {
    // Une clé sans en-tête (le corps du PEM, en base64, sur une seule ligne : la forme que les fichiers .env des hébergeurs ne coupent pas) est une clé PKCS8.
    const seul = t.replace(/\s+/g, "");
    if (/^[A-Za-z0-9+/]{200,}={0,2}$/.test(seul)) return `-----BEGIN PRIVATE KEY-----\n${(seul.match(/.{1,64}/g) ?? []).join("\n")}\n-----END PRIVATE KEY-----\n`;
    return t;
  }
  const corps = m[2].replace(/[^A-Za-z0-9+/=]/g, "");
  return `-----BEGIN ${m[1]}-----\n${(corps.match(/.{1,64}/g) ?? []).join("\n")}\n-----END ${m[1]}-----\n`;
};

/** De quoi a l'air la clé reçue, sans jamais en révéler le moindre caractère : pour comprendre un refus de lecture dans les journaux. */
export function formeDeLaCle(brut: string | undefined) {
  const t = (brut ?? "").trim();
  return { longueur: t.length, entete: t.includes("-----BEGIN"), pied: t.includes("-----END"), lignes: t.split(/\r?\n/).length, barresN: (t.match(/\\n/g) ?? []).length, espaces: (t.match(/ /g) ?? []).length };
}

const jour = 86_400_000;
/** Échéance demandée : ce que la banque autorise, sans dépasser 180 jours ; 90 jours si elle ne le dit pas. */
export function echeanceConsentement(maintenant: Date, maxSecondes?: number | null): Date {
  const jours = maxSecondes && maxSecondes > 0 ? Math.min(CONSENTEMENT_MAX_JOURS, Math.floor(maxSecondes / 86_400)) : CONSENTEMENT_DEFAUT_JOURS;
  // Une journée de marge : la banque refuse parfois une échéance qui touche exactement son maximum.
  return new Date(maintenant.getTime() + Math.max(1, jours - 1) * jour);
}
export const joursRestants = (jusquAu: string | Date, maintenant: Date) => Math.ceil((new Date(jusquAu).getTime() - maintenant.getTime()) / jour);

/** Date de départ de la lecture : un peu avant la dernière réussite, ou 90 jours en arrière au premier passage. */
export function dateDepartSynchro(derniere: string | Date | null, maintenant: Date): string {
  const t = derniere ? new Date(derniere).getTime() - CHEVAUCHEMENT_JOURS * jour : maintenant.getTime() - PREMIERE_SYNCHRO_JOURS * jour;
  return new Date(t).toISOString().slice(0, 10);
}

/** Choix du type d'utilisateur selon ce que la banque accepte : « business » pour une agence, sinon « personal ». */
export const typeUtilisateur = (psuTypes: string[] | undefined, agence: boolean): "business" | "personal" =>
  agence && psuTypes?.includes("business") ? "business" : "personal";

export type Banque = { nom: string; pays: string; logo: string | null; psuTypes: string[]; consentementMaxS: number | null; psuRequis: string[] };
export function lireBanques(json: unknown): Banque[] {
  const liste = (json as { aspsps?: unknown[] } | null)?.aspsps;
  if (!Array.isArray(liste)) return [];
  return liste.flatMap((a) => {
    const o = a as Record<string, unknown>;
    return typeof o.name === "string" && o.name ? [{ nom: o.name, pays: String(o.country ?? "FR"), logo: typeof o.logo === "string" ? o.logo : null, psuTypes: Array.isArray(o.psu_types) ? (o.psu_types as string[]) : [],
      consentementMaxS: typeof o.maximum_consent_validity === "number" ? o.maximum_consent_validity : null,
      psuRequis: Array.isArray(o.required_psu_headers) ? (o.required_psu_headers as unknown[]).map(String) : [] }] : [];
  }).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

export type CompteBanque = { uid: string; nom: string | null; iban_fin: string | null; /** Identifiant du compte qui ne change pas d'un consentement à l'autre (identification_hash). */ hash?: string | null };
export function lireComptes(json: unknown): CompteBanque[] {
  const brut = (json as { accounts?: unknown[] } | null)?.accounts;
  if (!Array.isArray(brut)) return [];
  const out: CompteBanque[] = [];
  for (const a of brut) {
    if (typeof a === "string") { out.push({ uid: a, nom: null, iban_fin: null, hash: null }); continue; }
    const o = (a ?? {}) as Record<string, unknown>;
    const uid = String(o.uid ?? o.account_uid ?? "");
    const iban = String((o.account_id as Record<string, unknown> | undefined)?.iban ?? o.iban ?? "").replace(/\s/g, "");
    const hash = typeof o.identification_hash === "string" ? o.identification_hash : null;
    if (uid) out.push({ hash, uid, nom: typeof o.name === "string" ? o.name.slice(0, 120) : typeof o.product === "string" ? o.product.slice(0, 120) : null, iban_fin: iban.length >= 4 ? iban.slice(-4) : null });
  }
  return out;
}

export type PageOperations = { lignes: LigneReleve[]; suite: string | null; ignorees: number };

/**
 * Les opérations d'une page de réponse : seuls les CRÉDITS comptabilisés (« BOOK ») deviennent des entrées d'argent.
 * Une opération encore en attente (« PDNG ») peut changer ou disparaître : on l'attend. Le libellé reprend le nom du
 * donneur d'ordre et la communication, pour reconnaître le locataire.
 */
export function lireOperations(json: unknown, cleCompte?: string | null): PageOperations {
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
    // La référence d'opération identifie la ligne d'une lecture à l'autre (elle n'est unique que par compte : on y joint le compte).
    const ref = typeof o.entry_reference === "string" && o.entry_reference && cleCompte ? `${cleCompte}:${o.entry_reference}` : undefined;
    lignes.push({ date, libelle: `${debiteur} ${rem}`.replace(/\s+/g, " ").trim().slice(0, 400) || "Virement reçu", montantCents: cents, ...(ref ? { reference: ref } : {}) });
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

// --- En-têtes de l'utilisateur présent (PSU) ---------------------------------------------------------
// Règle de l'agrégateur (FAQ « What are the PSU headers… ») : une lecture déclenchée par l'utilisateur transmet SES
// en-têtes, ce qui lève la limite de lectures « en arrière-plan » (souvent 4 par jour) ; une lecture programmée n'en
// transmet aucun. Si la banque en exige, il faut les fournir tous ou aucun (sinon l'erreur PSU_HEADER_NOT_PROVIDED).
const ENTETES_PSU: [nom: string, cle: string][] = [
  ["Psu-Ip-Address", "ip"], ["Psu-User-Agent", "userAgent"], ["Psu-Referer", "referer"], ["Psu-Accept", "accept"],
  ["Psu-Accept-Charset", "acceptCharset"], ["Psu-Accept-Encoding", "acceptEncoding"], ["Psu-Accept-language", "acceptLanguage"],
];
export type ValeursPsu = Partial<Record<"ip" | "userAgent" | "referer" | "accept" | "acceptCharset" | "acceptEncoding" | "acceptLanguage", string>>;

/** Les en-têtes à transmettre, ou null (lecture « en arrière-plan ») si l'on ne peut pas fournir tout ce que la banque exige. */
export function entetesPsu(requis: string[], valeurs: ValeursPsu): Record<string, string> | null {
  const fournis: Record<string, string> = {};
  for (const [nom, cle] of ENTETES_PSU) { const v = valeurs[cle as keyof ValeursPsu]?.trim(); if (v) fournis[nom] = v.slice(0, 500); }
  if (Object.keys(fournis).length === 0) return null;
  const connus = new Set(Object.keys(fournis).map((n) => n.toLowerCase()));
  return requis.every((r) => connus.has(r.toLowerCase())) ? fournis : null;
}

/** L'adresse IP du visiteur, telle que la voit le serveur frontal (premier maillon de X-Forwarded-For). */
export const adresseIpVisiteur = (h: { get(n: string): string | null }) => (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim() || undefined;

// --- Erreurs de l'agrégateur ----------------------------------------------------------------------------
const AUTORISATION_PERDUE = new Set(["EXPIRED_SESSION", "CLOSED_SESSION", "REVOKED_SESSION", "SESSION_DOES_NOT_EXIST", "ACCESS_DENIED", "UNAUTHORIZED_ACCESS"]);
export type ErreurLue = { message: string; autorisationPerdue: boolean };
/** Dit en clair ce qui s'est passé, sans jamais reprendre ce que la banque a écrit. */
export function lireErreurAgregateur(status: number, code: string | null): ErreurLue {
  if (code && AUTORISATION_PERDUE.has(code)) return { message: "L'autorisation a expiré ou a été retirée : reconnectez votre banque.", autorisationPerdue: true };
  if (status === 429 || code === "ASPSP_RATE_LIMIT_EXCEEDED") return { message: "Votre banque limite le nombre de lectures automatiques par jour : nouvelle tentative plus tard.", autorisationPerdue: false };
  if (code === "WRONG_TRANSACTIONS_PERIOD" || code === "DATE_FROM_IN_FUTURE") return { message: "Votre banque refuse cette période de lecture. Reconnectez-la pour repartir d'une autorisation récente.", autorisationPerdue: false };
  return { message: `Votre banque n'a pas pu être lue (erreur ${status}${code ? `, ${code}` : ""}). Nouvelle tentative plus tard.`, autorisationPerdue: false };
}
