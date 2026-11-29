// Paiement des offres avec Stripe, par l'API REST (aucune bibliothèque de plus). Le prix vient toujours des paliers en base, jamais du navigateur.
// Les fonctions pures (encodage, signature) sont testées ; les appels réseau ne partent que si la clé secrète est réglée.
import { createHmac, timingSafeEqual } from "node:crypto";

export const TOLERANCE_STRIPE_SECONDES = 300;

/** Encode un objet imbriqué au format de formulaire de Stripe : { a: { b: 1 }, c: [{ d: 2 }] } → a[b]=1&c[0][d]=2. */
export function encoderFormulaire(valeur: Record<string, unknown>): string {
  const paires: [string, string][] = [];
  const aplatir = (v: unknown, cle: string) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) v.forEach((x, i) => aplatir(x, `${cle}[${i}]`));
    else if (typeof v === "object") for (const [k, x] of Object.entries(v)) aplatir(x, `${cle}[${k}]`);
    else paires.push([cle, String(v)]);
  };
  for (const [k, v] of Object.entries(valeur)) aplatir(v, k);
  return paires.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
}

/** En-tête Stripe-Signature : « t=<secondes>,v1=<HMAC-SHA256 hex de "t.corps">[,v1=…] ». Vrai si une signature correspond et si le message est récent. */
export function verifierSignatureStripe(secret: string, entete: string | null, corps: string, maintenant = Date.now()): boolean {
  if (!secret || !entete) return false;
  const t = /(?:^|,)t=(\d{1,12})(?:,|$)/.exec(entete)?.[1];
  const signatures = [...entete.matchAll(/(?:^|,)v1=([0-9a-f]{64})(?=,|$)/g)].map((m) => m[1]);
  if (!t || signatures.length === 0) return false;
  if (Math.abs(maintenant / 1000 - Number(t)) > TOLERANCE_STRIPE_SECONDES) return false;
  const attendu = createHmac("sha256", secret).update(`${t}.${corps}`).digest();
  return signatures.some((s) => { const recu = Buffer.from(s, "hex"); return recu.length === attendu.length && timingSafeEqual(recu, attendu); });
}

/** Pour les tests et les essais : signe un corps comme le fait Stripe. */
export const signerPourStripe = (secret: string, corps: string, maintenant = Date.now()) => {
  const t = Math.floor(maintenant / 1000);
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${corps}`).digest("hex")}`;
};

type Appel = { methode?: "GET" | "POST" | "DELETE"; chemin: string; corps?: Record<string, unknown>; cle: string };
export async function appelStripe<T = Record<string, unknown>>({ methode = "POST", chemin, corps, cle }: Appel): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  try {
    const r = await fetch(`https://api.stripe.com/v1${chemin}`, {
      method: methode, headers: { authorization: `Bearer ${cle}`, ...(corps ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
      body: corps ? encoderFormulaire(corps) : undefined, cache: "no-store", signal: AbortSignal.timeout(20_000),
    });
    const json = (await r.json()) as { error?: { message?: string } } & T;
    if (!r.ok) return { ok: false, message: json.error?.message ?? `Stripe a répondu ${r.status}.` };
    return { ok: true, data: json as T };
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : "Stripe n'a pas répondu." }; }
}

export type DonneesAbonnement = { organisationId: string; plan: string; nomPlan: string; lots: number; prixCents: number };

/** Corps de la session de paiement : un abonnement mensuel, au prix du palier choisi, avec les informations qui permettront d'activer l'offre au retour du webhook. */
export function corpsSessionPaiement(d: DonneesAbonnement & { email: string; urlSucces: string; urlAnnulation: string }): Record<string, unknown> {
  const meta = { organisation_id: d.organisationId, plan: d.plan, lots: String(d.lots) };
  return {
    mode: "subscription", locale: "fr", client_reference_id: d.organisationId, customer_email: d.email || undefined,
    success_url: d.urlSucces, cancel_url: d.urlAnnulation, allow_promotion_codes: true, billing_address_collection: "required",
    line_items: [{ quantity: 1, price_data: { currency: "eur", unit_amount: d.prixCents, recurring: { interval: "month" },
      product_data: { name: `Quittancio ${d.nomPlan} : ${d.lots} logement${d.lots > 1 ? "s" : ""}` } } }],
    metadata: meta, subscription_data: { metadata: meta },
  };
}
