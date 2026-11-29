"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { chiffrer } from "./chiffrement";
import { lireErreur } from "./erreurs";
import { ibanValide, normaliserIban } from "./iban";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

/** Le compte sur lequel les locataires virent le loyer : il figure sur l'avis d'échéance et dans leur espace. */
export async function enregistrerCoordonneesPaiement(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  if (!texte(f, "titulaire")) return { erreur: "Indiquez le titulaire du compte." };
  if (!ibanValide(texte(f, "iban"))) return { erreur: "Cet IBAN n'est pas valide. Vérifiez-le sur votre relevé d'identité bancaire." };
  const iban = normaliserIban(texte(f, "iban"));
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_coordonnees_paiement", { p_org: organisation.id, p_titulaire: texte(f, "titulaire"), p_iban_chiffre: chiffrer(iban), p_iban_fin: iban.slice(-4) });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Coordonnées enregistrées. Vos locataires les verront dans leur espace et sur leur avis d'échéance." };
}

export async function reglerEnvois(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  const jours = Number.parseInt(texte(f, "jours"), 10);
  if (!Number.isInteger(jours) || jours < 1 || jours > 15) return { erreur: "L'avis d'échéance part entre 1 et 15 jours avant la date." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("regler_envois", { p_org: organisation.id, p_avis: f.get("avis") === "on", p_jours: jours, p_quittance: f.get("quittance") === "on" });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Réglage enregistré. Le premier passage aura lieu cette nuit." };
}
