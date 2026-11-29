import type { SupabaseClient } from "@supabase/supabase-js";
import { adresseDe } from "@/components/logements";

export type Bailleur = { nom: string; adresse: string };

/**
 * Qui délivre le document pour ce logement. Sur un compte d'agence, le bailleur est le propriétaire du logement (le mandant, lié au lot par son
 * mandat) : c'est lui qui figure sur la quittance, l'avis et les courriers. Un logement sans mandat, ou un compte qui n'est pas une agence,
 * garde le bailleur du compte (`parDefaut`). Les règles d'accès de la base s'appliquent (client de l'utilisateur) ou non (client de service, passage de nuit).
 */
export async function bailleurDuLot(client: SupabaseClient, lotId: string, parDefaut: Bailleur): Promise<Bailleur> {
  const { data: lot } = await client.from("lots").select("mandat_id").eq("id", lotId).maybeSingle();
  if (!lot?.mandat_id) return parDefaut;
  const { data: m } = await client.from("mandats").select("proprietaires(prenom, nom, adresse, code_postal, ville)").eq("id", lot.mandat_id as string).maybeSingle();
  const p = (m as unknown as { proprietaires: { prenom: string; nom: string; adresse: string | null; code_postal: string | null; ville: string | null } | null } | null)?.proprietaires;
  if (!p) return parDefaut;
  return { nom: [p.prenom, p.nom].filter(Boolean).join(" ") || parDefaut.nom, adresse: adresseDe(p) || parDefaut.adresse };
}
