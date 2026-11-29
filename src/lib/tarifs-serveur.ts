import "server-only";
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { cache } from "react";
import type { Palier } from "./tarifs";

/** Les paliers de l'offre Plus, lus à chaque visite (un changement de prix se voit aussitôt). Liste vide si la base ne répond pas : le site affiche alors « tarif à venir ». */
export const paliersPlus = cache(async (): Promise<Palier[]> => {
  try {
    await connection();
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await supabase.from("paliers_tarifs").select("lots_max, prix_mensuel_cents").eq("plan_code", "plus").order("ordre");
    if (error || !data) return [];
    return data as Palier[];
  } catch (erreur) {
    if ((erreur as { digest?: string }).digest) throw erreur;
    return [];
  }
});
