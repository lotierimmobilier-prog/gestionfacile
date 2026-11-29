import "server-only";
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { cache } from "react";
import { LOTS_GRATUITS } from "./offres";

/**
 * Nombre de logements compris dans l'offre gratuite, tel que réglé dans l'administration (plans.lots_max).
 * Les pages publiques l'affichent ; la base, elle, l'applique. Lu à chaque visite (une seule fois par page),
 * pour qu'un changement dans l'administration se voie aussitôt. Si la base ne répond pas, la valeur
 * d'origine sert de repli.
 */
export const lotsGratuits = cache(async (): Promise<number> => {
  try {
    await connection();
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await supabase.from("plans").select("lots_max").eq("code", "gratuit").single();
    if (error || !data?.lots_max) return LOTS_GRATUITS;
    return data.lots_max as number;
  } catch (erreur) {
    // Pendant la construction du site, il n'y a pas de visite : Next interrompt ici, et c'est voulu.
    if ((erreur as { digest?: string }).digest) throw erreur;
    return LOTS_GRATUITS;
  }
});
