import "server-only";
import { dechiffrer } from "./chiffrement";
import { clientService } from "./supabase/service";

// Services externes (Stripe, DocuSeal). Les clés se saisissent dans l'administration de la plateforme : elles sont chiffrées avant d'arriver
// en base (clé CLE_CHIFFREMENT du serveur) et ne sont jamais renvoyées au navigateur. À défaut, une variable d'environnement du même nom est lue.
// Les fonctions qui s'en servent (paiement des offres, signature) appellent `lireSecret` ; tant qu'une clé manque, rien n'est proposé.

export type CleIntegration =
  | "STRIPE_CLE_SECRETE" | "NEXT_PUBLIC_STRIPE_CLE_PUBLIQUE" | "STRIPE_WEBHOOK_SECRET" | "STRIPE_PRIX_PLUS" | "STRIPE_PRIX_PRO"
  | "DOCUSEAL_CLE_API" | "DOCUSEAL_URL" | "DOCUSEAL_WEBHOOK_SECRET";

type Def = { cle: CleIntegration; obligatoire: boolean; aide: string; debut?: string };
export const SERVICES: { code: string; nom: string; role: string; cles: Def[] }[] = [
  { code: "stripe", nom: "Stripe", role: "Paiement en ligne des offres Plus et Pro Agence (abonnements).", cles: [
    { cle: "STRIPE_CLE_SECRETE", obligatoire: true, debut: "sk_", aide: "Clé secrète (sk_live_… ou sk_test_…). Stripe, Développeurs, Clés API." },
    { cle: "STRIPE_WEBHOOK_SECRET", obligatoire: true, debut: "whsec_", aide: "Secret de signature du webhook (whsec_…). Adresse à déclarer chez Stripe : /api/stripe/webhook." },
    { cle: "NEXT_PUBLIC_STRIPE_CLE_PUBLIQUE", obligatoire: false, debut: "pk_", aide: "Clé publiable (pk_…), seulement si un formulaire de paiement est affiché sur le site." },
    { cle: "STRIPE_PRIX_PLUS", obligatoire: false, debut: "price_", aide: "Identifiant du prix mensuel de l'offre Plus (price_…)." },
    { cle: "STRIPE_PRIX_PRO", obligatoire: false, debut: "price_", aide: "Identifiant du prix mensuel de l'offre Pro Agence (price_…)." },
  ] },
  { code: "docuseal", nom: "DocuSeal", role: "Signature électronique des documents (bail, avenants, états des lieux).", cles: [
    { cle: "DOCUSEAL_CLE_API", obligatoire: true, aide: "Clé API (jeton X-Auth-Token). DocuSeal, Paramètres, API." },
    { cle: "DOCUSEAL_WEBHOOK_SECRET", obligatoire: true, aide: "Secret partagé du webhook. Adresse à déclarer chez DocuSeal : /api/docuseal/webhook." },
    { cle: "DOCUSEAL_URL", obligatoire: false, debut: "https://", aide: "Adresse de l'API : https://api.docuseal.eu (compte européen) ou celle de votre instance. Défaut : https://api.docuseal.eu." },
  ] },
];
export const CLES_INTEGRATIONS = SERVICES.flatMap((s) => s.cles.map((c) => c.cle));
export const definitionCle = (cle: string) => SERVICES.flatMap((s) => s.cles).find((c) => c.cle === cle);

/** Valeur d'une clé, pour s'en servir côté serveur : celle de l'administration, à défaut la variable d'environnement. Jamais pour l'envoyer au navigateur. */
export async function lireSecret(cle: CleIntegration): Promise<string | null> {
  try {
    const { data } = await clientService().from("secrets_plateforme").select("valeur_chiffree").eq("cle", cle).maybeSingle();
    if (data?.valeur_chiffree) return dechiffrer(data.valeur_chiffree as string);
  } catch (e) { console.error("lecture d'une clé de service", cle, (e as Error).message); }
  return process.env[cle]?.trim() || null;
}

export type Stockee = { cle: string; fin: string; updated_at: string };
export type EtatCle = { cle: CleIntegration; obligatoire: boolean; aide: string; regle: boolean; source: "administration" | "serveur" | null; fin: string | null; misAJour: string | null };
export type EtatService = { code: string; nom: string; role: string; actif: boolean; cles: EtatCle[] };

/** Présence de chaque clé (administration ou environnement), sans jamais lire de valeur. */
export function etatIntegrations(stockees: Stockee[]): EtatService[] {
  const parCle = new Map(stockees.map((s) => [s.cle, s]));
  return SERVICES.map((s) => {
    const cles = s.cles.map((d): EtatCle => {
      const st = parCle.get(d.cle);
      const env = Boolean(process.env[d.cle]?.trim());
      return { cle: d.cle, obligatoire: d.obligatoire, aide: d.aide, regle: Boolean(st) || env, source: st ? "administration" : env ? "serveur" : null, fin: st?.fin ?? null, misAJour: st?.updated_at ?? null };
    });
    return { code: s.code, nom: s.nom, role: s.role, cles, actif: cles.filter((c) => c.obligatoire).every((c) => c.regle) };
  });
}
