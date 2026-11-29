import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Client avec la clé de service : il contourne les règles d'accès. Réservé au serveur, pour les tâches que le navigateur
 * ne doit jamais pouvoir lancer (passage quotidien, lecture des comptes bancaires). Toujours vérifier le droit de
 * l'utilisateur AVANT de s'en servir.
 */
export function clientService() {
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!cle) throw new Error("SUPABASE_SERVICE_ROLE_KEY n'est pas réglée.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, cle, { auth: { persistSession: false, autoRefreshToken: false } });
}
