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

/**
 * Enregistre un indice publié par l'Insee (IRL ou ILC). Chaque valeur est lue sur la publication officielle : rien n'est jamais préenregistré
 * pour l'ILC. La base vérifie que l'appelant administre la plateforme.
 */
export async function enregistrerIndice(_: Retour, f: FormData): Promise<Retour> {
  const code = String(f.get("code") ?? ""), annee = Number(f.get("annee")), trimestre = Number(f.get("trimestre"));
  const valeur = Number(String(f.get("valeur") ?? "").trim().replace(",", ".")), publie = String(f.get("publie_le") ?? "");
  if (!["IRL", "ILC"].includes(code)) return { erreur: "Choisissez l'indice : IRL ou ILC." };
  if (!Number.isInteger(annee) || annee < 1990 || annee > 2100) return { erreur: "Indiquez l'année de l'indice." };
  if (![1, 2, 3, 4].includes(trimestre)) return { erreur: "Indiquez le trimestre (1 à 4)." };
  if (!Number.isFinite(valeur) || valeur <= 0 || valeur > 9999) return { erreur: "Indiquez la valeur de l'indice, par exemple 148,06." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publie)) return { erreur: "Indiquez la date de publication." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("admin_enregistrer_indice", { p_code: code, p_zone: "metropole", p_annee: annee, p_trimestre: trimestre, p_valeur: valeur, p_publie_le: publie });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/admin");
  return { info: `${code} du ${trimestre === 1 ? "1er" : `${trimestre}e`} trimestre ${annee} enregistré : ${valeur.toFixed(2).replace(".", ",")}.` };
}
