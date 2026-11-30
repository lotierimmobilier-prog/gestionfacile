import "server-only";
import { construireJwt, lireErreurAgregateur, lireBanques, lireComptes, lireOperations, normaliserPem, type Banque, type CompteBanque } from "./open-banking";
import type { LigneReleve } from "./releve";

// Appels à l'API d'Enable Banking (agrégateur agréé, comme dans Collab). Sans identifiants sur le serveur, la
// synchronisation n'est pas proposée et aucun appel n'est jamais fait : c'est ce qui garantit qu'elle ne coûte rien
// tant que le contrat de l'agrégateur n'est pas signé.
const API_PRODUCTION = "https://api.enablebanking.com";

/** Une réponse en erreur de l'agrégateur : on ne garde que le statut et le code (jamais le texte, qui peut citer la banque). */
export class ErreurAgregateur extends Error {
  constructor(readonly status: number, readonly code: string | null) { super(`L'agrégateur bancaire a répondu ${status}${code ? ` (${code})` : ""}.`); }
}

export function configuration() {
  const appId = process.env.ENABLE_BANKING_APP_ID?.trim(), cle = process.env.ENABLE_BANKING_CLE_PRIVEE;
  if (!appId || !cle?.trim()) return null;
  // L'adresse de l'API ne se change qu'en développement (banque simulée) : en production, c'est toujours la vraie.
  const base = process.env.NODE_ENV === "production" ? API_PRODUCTION : (process.env.ENABLE_BANKING_API_URL?.trim().replace(/\/$/, "") || API_PRODUCTION);
  return { appId, cle: normaliserPem(cle), base };
}
export const synchroDisponible = () => configuration() !== null;
/**
 * La connexion bancaire est-elle ouverte à tous les clients ? Tant que l'agrégateur n'a pas levé la restriction de l'application
 * (contrat signé : il ne lit alors que les comptes reliés par le titulaire), seule l'administration de la plateforme peut relier une banque.
 * À régler avec ENABLE_BANKING_OUVERT=oui une fois la restriction levée.
 */
export const ouverteAuPublic = () => process.env.ENABLE_BANKING_OUVERT?.trim().toLowerCase() === "oui";
/** La synchronisation est-elle proposée à cette personne ? `admin` : administre la plateforme. */
export const synchroProposee = (admin: boolean) => synchroDisponible() && (ouverteAuPublic() || admin);
export { lireErreurAgregateur };

async function appel(chemin: string, init: RequestInit & { revalider?: number } = {}) {
  const c = configuration();
  if (!c) throw new Error("Synchronisation bancaire non configurée.");
  const { revalider, ...reste } = init;
  const r = await fetch(`${c.base}${chemin}`, {
    ...reste, headers: { Authorization: `Bearer ${construireJwt(c.appId, c.cle)}`, "Content-Type": "application/json", ...(reste.headers ?? {}) },
    ...(revalider ? { next: { revalidate: revalider } } : { cache: "no-store" as const }),
  });
  // Rien de ce que dit la banque (libellés, montants, IBAN) n'entre dans un message d'erreur ni dans un journal.
  if (!r.ok) {
    const corps = (await r.json().catch(() => null)) as { error?: unknown } | null;
    throw new ErreurAgregateur(r.status, typeof corps?.error === "string" ? corps.error : null);
  }
  return r.json() as Promise<unknown>;
}

export async function listerBanques(pays = "FR"): Promise<Banque[]> {
  return lireBanques(await appel(`/aspsps?country=${encodeURIComponent(pays)}`, { revalider: 3600 }));
}

/** Démarre le consentement : renvoie l'adresse de la banque où le bailleur donne son accord. */
export async function demarrerAutorisation(o: { banque: string; pays: string; psuType: "business" | "personal"; etat: string; urlRetour: string; jusquAu: Date }): Promise<string> {
  const d = await appel("/auth", { method: "POST", body: JSON.stringify({
    access: { valid_until: o.jusquAu.toISOString() }, aspsp: { name: o.banque, country: o.pays }, state: o.etat, redirect_url: o.urlRetour, psu_type: o.psuType }) }) as { url?: string };
  if (!d?.url || !/^https:\/\//.test(d.url) && configuration()?.base === API_PRODUCTION) throw new Error("Réponse d'autorisation sans adresse valable.");
  return d.url;
}

/** Échange le code de retour contre l'accès aux comptes. L'identifiant de session n'est pas conservé : il ne sert plus. */
export async function creerSession(code: string): Promise<CompteBanque[]> {
  const d = await appel("/sessions", { method: "POST", body: JSON.stringify({ code }) });
  const comptes = lireComptes(d);
  // Certaines banques ne donnent pas l'IBAN à la création : on le demande, pour n'en garder que les quatre derniers chiffres.
  for (const c of comptes.filter((x) => !x.iban_fin)) {
    try { const det = lireComptes({ accounts: [{ uid: c.uid, ...(await appel(`/accounts/${encodeURIComponent(c.uid)}/details`) as object) }] })[0]; c.iban_fin = det?.iban_fin ?? null; c.nom = c.nom ?? det?.nom ?? null; } catch { /* l'IBAN est facultatif */ }
  }
  return comptes;
}

/** Les entrées d'argent d'un compte depuis une date (incluse), page après page (plafonné à dix pages). */
export async function lireEntrees(compte: CompteBanque, depuis: string, o: { psu?: Record<string, string> | null; maxPages?: number } = {}): Promise<{ lignes: LigneReleve[]; ignorees: number }> {
  const lignes: LigneReleve[] = []; let ignorees = 0, suite: string | null = null;
  for (let page = 0; page < (o.maxPages ?? 10); page++) {
    const qs = new URLSearchParams({ date_from: depuis });
    if (suite) qs.set("continuation_key", suite);
    const p = lireOperations(await appel(`/accounts/${encodeURIComponent(compte.uid)}/transactions?${qs}`, { headers: o.psu ?? {} }), compte.hash);
    lignes.push(...p.lignes); ignorees += p.ignorees; suite = p.suite;
    if (!suite) break;
  }
  return { lignes, ignorees };
}
