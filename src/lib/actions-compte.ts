"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServeur } from "./supabase/serveur";
import { lireErreur } from "./erreurs";
import type { TypeOrganisation } from "./types";

export type Retour = { erreur?: string; info?: string } | undefined;

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

export async function inscrire(_: Retour, f: FormData): Promise<Retour> {
  const email = texte(f, "email"), motDePasse = String(f.get("mot_de_passe") ?? "");
  const prenom = texte(f, "prenom"), nom = texte(f, "nom");
  if (!prenom || !nom) return { erreur: "Indiquez votre prénom et votre nom." };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { erreur: "Cette adresse e-mail n'est pas valide." };
  if (motDePasse.length < 10) return { erreur: "Choisissez un mot de passe d'au moins 10 caractères." };

  const supabase = await supabaseServeur();
  const { data, error } = await supabase.auth.signUp({ email, password: motDePasse, options: { data: { prenom, nom } } });
  if (error) {
    return { erreur: error.code === "user_already_exists" ? "Un compte existe déjà avec cette adresse. Connectez-vous." : "L'inscription n'a pas pu aboutir. Réessayez." };
  }
  if (!data.session) return { info: "Nous vous avons envoyé un e-mail. Cliquez sur le lien qu'il contient pour activer votre compte." };
  redirect("/bienvenue");
}

export async function connecter(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.auth.signInWithPassword({ email: texte(f, "email"), password: String(f.get("mot_de_passe") ?? "") });
  if (error) return { erreur: "Adresse e-mail ou mot de passe incorrect." };
  redirect("/tableau-de-bord");
}

export async function deconnecter() {
  const supabase = await supabaseServeur();
  await supabase.auth.signOut();
  redirect("/connexion");
}

export async function creerCompte(_: Retour, f: FormData): Promise<Retour> {
  const type = texte(f, "type") as TypeOrganisation;
  const nom = texte(f, "nom");
  const lots = Number.parseInt(texte(f, "lots"), 10);
  if (!["particulier", "sci", "agence"].includes(type)) return { erreur: "Dites-nous qui vous êtes pour continuer." };
  if (!nom) return { erreur: "Donnez un nom à votre compte." };

  const supabase = await supabaseServeur();
  const { data: org, error } = await supabase.rpc("creer_organisation", {
    p_nom: nom, p_type: type, p_lots_annonces: Number.isFinite(lots) ? lots : null,
  });
  if (error) return { erreur: lireErreur(error).message };
  if (f.get("exemple") === "on") await supabase.rpc("charger_exemple", { p_org: org });
  revalidatePath("/", "layout");
  redirect("/tableau-de-bord");
}
