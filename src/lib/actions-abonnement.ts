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
