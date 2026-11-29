import "server-only";
import { aujourdhuiParis } from "./dates";
import { dechiffrer } from "./chiffrement";
import { lireOrg, type Org } from "./envois-auto";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

type Client = Awaited<ReturnType<typeof supabaseServeur>>;

/** Premier jour du mois (« AAAA-MM-01 ») décalé de n mois. */
export function decalerMois(mois: string, n: number): string {
  const [a, m] = mois.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 10);
}
/** Le mois qu'on appelle par défaut : le mois suivant, comme le fait l'envoi du 25. */
export const moisParDefaut = () => decalerMois(`${aujourdhuiParis().slice(0, 7)}-01`, 1);
export const moisValide = (v: string | undefined): string | null => (v && /^\d{4}-(0[1-9]|1[0-2])-01$/.test(v) ? v : null);

/** Ce qui sert aux appels lancés à la main : le compte, avec le nom de l'agence ou du bailleur et le compte où payer (déchiffré côté serveur). */
export async function organisationPourAppels(supabase: Client): Promise<{ org: Org; organisationId: string }> {
  const c = await contexte();
  const { data } = await supabase.rpc("coordonnees_paiement_pour_envoi", { p_org: c.organisation.id });
  const ligne = ((data ?? []) as { titulaire: string; iban_chiffre: string; banque: string | null }[])[0] ?? null;
  let coordonnees: { titulaire: string; iban_chiffre: string; banque: string | null } | null = null;
  if (ligne) { try { dechiffrer(ligne.iban_chiffre); coordonnees = ligne; } catch { coordonnees = null; } }
  return { org: await lireOrg(supabase, c.organisation.id, c.marque?.email_contact || c.email, coordonnees), organisationId: c.organisation.id };
}
