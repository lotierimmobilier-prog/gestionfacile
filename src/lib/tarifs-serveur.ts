import "server-only";
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { cache } from "react";
import type { Palier } from "./tarifs";

async function lirePaliers(plan: string): Promise<Palier[]> {
  try {
    await connection();
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await supabase.from("paliers_tarifs").select("lots_max, prix_mensuel_cents").eq("plan_code", plan).order("ordre");
    if (error || !data) return [];
    return data as Palier[];
  } catch (erreur) {
    if ((erreur as { digest?: string }).digest) throw erreur;
    return [];
  }
}

/** Les paliers d'une offre, lus à chaque visite (un changement de prix se voit aussitôt). Liste vide si la base ne répond pas : le site affiche alors « tarif à venir ». */
export const paliersPlus = cache(() => lirePaliers("plus"));
export const paliersPro = cache(() => lirePaliers("pro"));

export type OptionPro = { code: string; libelle: string; detail: string; supplement_mensuel_cents: number };
/** Les options de l'offre Pro encore proposées, avec leur supplément mensuel TTC (0 = incluse). */
export const optionsPro = cache(async (): Promise<OptionPro[]> => {
  try {
    await connection();
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await supabase.from("options_pro").select("code, libelle, detail, supplement_mensuel_cents").eq("actif", true).order("ordre");
    if (error || !data) return [];
    return data as OptionPro[];
  } catch (erreur) {
    if ((erreur as { digest?: string }).digest) throw erreur;
    return [];
  }
});
