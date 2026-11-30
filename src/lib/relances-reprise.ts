import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NIVEAU_RECOMMANDE } from "./relances";
import { choisirReprises, type RelanceEnregistree, type TraceEnvoi } from "./relances-choix";

/** Les relances automatiques enregistrées dont l'e-mail n'est pas parti, à renvoyer : voir `choisirReprises` pour les règles. */
export async function relancesARepasser(service: SupabaseClient, aujourdhui: Date = new Date()) {
  const depuis = new Date(aujourdhui.getTime() - 5 * 86_400_000).toISOString();
  const { data: relances, error } = await service.from("relances").select("id, bail_id, organisation_id, niveau, created_at")
    .eq("automatique", true).lt("niveau", NIVEAU_RECOMMANDE).gte("created_at", depuis);
  if (error) throw new Error(`reprise : lecture des relances ${error.code}`);
  const liste = (relances ?? []) as RelanceEnregistree[];
  if (liste.length === 0) return [];
  const [{ data: envois, error: e2 }, { data: retards, error: e3 }] = await Promise.all([
    service.from("envois_emails").select("reference_id, statut").eq("nature", "relance").in("reference_id", liste.map((r) => r.id)),
    service.from("echeances_etat").select("bail_id").in("bail_id", [...new Set(liste.map((r) => r.bail_id))]).eq("en_retard", true),
  ]);
  if (e2 || e3) throw new Error(`reprise : lecture des envois ${(e2 ?? e3)?.code}`);
  return choisirReprises(liste, (envois ?? []) as TraceEnvoi[], new Set((retards ?? []).map((x) => String(x.bail_id))));
}
