"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { estProprietaire } from "./droits";
import { lireErreur } from "./erreurs";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

/** Résilie l'abonnement : le compte repasse à l'offre gratuite, les données sont conservées. Seul le titulaire le peut, après avoir coché la confirmation. */
export async function resilierAbonnement(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  if (!estProprietaire(c.role)) return { erreur: "Seul le titulaire du compte peut résilier l'abonnement." };
  if (f.get("confirmer") !== "on") return { erreur: "Cochez la case pour confirmer la résiliation." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("resilier_abonnement", { p_org: c.organisation.id });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Votre abonnement est résilié : votre compte est revenu à l'offre gratuite. Vos données sont conservées." };
}

/** Enregistre l'offre voulue et le nombre de logements souhaités (le prix se calcule avec les paliers). L'administration active ensuite l'offre. */
export async function demanderOffre(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  if (!estProprietaire(c.role)) return { erreur: "Seul le titulaire du compte peut choisir l'offre." };
  const lots = Number.parseInt(String(f.get("lots") ?? ""), 10), plan = String(f.get("plan") ?? "");
  if (!Number.isInteger(lots) || lots < 1) return { erreur: "Indiquez le nombre de logements souhaité." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("demander_offre", { p_org: c.organisation.id, p_plan: plan, p_lots: lots });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: `Votre demande est enregistrée : offre ${plan === "pro" ? "Pro Agence" : "Plus"}, ${lots} logement${lots > 1 ? "s" : ""}. Nous l'activons sur votre compte et vous prévenons.` };
}

export async function annulerDemandeOffre(f: FormData) {
  void f;
  const c = await contexte();
  if (!estProprietaire(c.role)) return;
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_demande_offre", { p_org: c.organisation.id });
  revalidatePath("/", "layout");
}

/** Réservé à l'administration de la plateforme : met le compte ouvert sur la formule choisie, tout de suite, pour la tester. Les données ne sont jamais touchées. */
export async function testerFormule(f: FormData) {
  const c = await contexte();
  const plan = String(f.get("plan") ?? "");
  if (!["gratuit", "plus", "pro"].includes(plan)) return;
  const supabase = await supabaseServeur();
  const { data: admin } = await supabase.rpc("est_admin_plateforme");
  if (!admin) return;
  const { error } = await supabase.rpc("admin_changer_offre", { p_org: c.organisation.id, p_plan: plan, p_statut: "actif", p_essai_fin: null });
  if (error) console.error("tester formule", error.code);
  revalidatePath("/", "layout");
}
