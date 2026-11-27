"use server";

import { revalidatePath } from "next/cache";
import { supabaseServeur } from "./supabase/serveur";
import { lireErreur } from "./erreurs";
import type { Retour } from "./actions-compte";

/** Change l'offre d'un compte. La base vérifie que l'appelant administre la plateforme. */
export async function changerOffre(_: Retour, f: FormData): Promise<Retour> {
  const statut = String(f.get("statut") ?? "");
  const essaiFin = String(f.get("essai_fin") ?? "") || null;
  if (statut === "essai" && !essaiFin) return { erreur: "Indiquez la date de fin de l'essai." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("admin_changer_offre", {
    p_org: String(f.get("organisation") ?? ""), p_plan: String(f.get("plan") ?? ""), p_statut: statut, p_essai_fin: essaiFin,
  });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/admin");
  return { info: "Offre mise à jour." };
}
