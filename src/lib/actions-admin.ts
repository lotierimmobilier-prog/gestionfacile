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

/** Règle l'espace de documents d'une offre, en Mo. Vaut tout de suite pour tous les comptes de cette offre. */
export async function changerStockage(_: Retour, f: FormData): Promise<Retour> {
  const mo = Number(String(f.get("mo") ?? "").trim().replace(",", "."));
  if (!Number.isFinite(mo) || mo < 0 || mo > 5120) return { erreur: "Indiquez un nombre de Mo entre 0 et 5 120." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("admin_changer_stockage", { p_plan: String(f.get("plan") ?? ""), p_octets: Math.round(mo * 1048576) });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/admin");
  return { info: "Espace mis à jour." };
}

/** Règle le nombre de logements compris dans l'offre gratuite. Vaut pour tous les comptes gratuits, dès maintenant. */
export async function changerLotsGratuits(_: Retour, f: FormData): Promise<Retour> {
  const lots = Number(String(f.get("lots") ?? "").trim());
  if (!Number.isInteger(lots) || lots < 1 || lots > 50) return { erreur: "Indiquez un nombre entier de logements, entre 1 et 50." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("admin_changer_lots_gratuits", { p_lots: lots });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: `L'offre gratuite comprend maintenant ${lots} logement${lots > 1 ? "s" : ""}.` };
}
