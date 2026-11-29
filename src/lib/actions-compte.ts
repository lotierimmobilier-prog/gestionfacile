"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServeur } from "./supabase/serveur";
import { lireErreur } from "./erreurs";
import { URL_SITE } from "./produit";
import type { TypeOrganisation } from "./types";

export type Retour = { erreur?: string; info?: string } | undefined;

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

export async function inscrire(_: Retour, f: FormData): Promise<Retour> {
  const email = texte(f, "email"), motDePasse = String(f.get("mot_de_passe") ?? "");
  const prenom = texte(f, "prenom"), nom = texte(f, "nom");
  if (!prenom || !nom) return { erreur: "Indiquez votre prénom et votre nom." };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { erreur: "Cette adresse e-mail n'est pas valide." };
  if (motDePasse.length < 10) return { erreur: "Choisissez un mot de passe d'au moins 10 caractères." };
  if (f.get("conditions") !== "on") return { erreur: "Pour créer un compte, acceptez les conditions générales d'utilisation." };

  const supabase = await supabaseServeur();
  const { data, error } = await supabase.auth.signUp({ email, password: motDePasse, options: { data: { prenom, nom, conditions_acceptees_le: new Date().toISOString() }, emailRedirectTo: `${await origine()}/auth/retour` } });
  if (error) {
    return { erreur: error.code === "user_already_exists" ? "Un compte existe déjà avec cette adresse. Connectez-vous." : "L'inscription n'a pas pu aboutir. Réessayez." };
  }
  if (!data.session) return { info: "Nous vous avons envoyé un e-mail. Cliquez sur le lien qu'il contient pour activer votre compte." };
  redirect("/bienvenue");
}

/** Adresse du site telle que le visiteur la voit ; à défaut, l'adresse publique réglée. */
async function origine() {
  return (await headers()).get("origin") ?? URL_SITE;
}

/** Envoie le lien de nouveau mot de passe. La réponse est la même que l'adresse existe ou non. */
export async function demanderNouveauMotDePasse(_: Retour, f: FormData): Promise<Retour> {
  const email = texte(f, "email");
  if (!/^\S+@\S+\.\S+$/.test(email)) return { erreur: "Cette adresse e-mail n'est pas valide." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${await origine()}/auth/retour?suite=mot-de-passe` });
  if (error?.status === 429) return { erreur: "Trop de demandes en peu de temps. Réessayez dans quelques minutes." };
  return { info: "Si un compte existe avec cette adresse, un e-mail vient de partir. Le lien qu'il contient est valable une heure." };
}

export async function changerMotDePasse(_: Retour, f: FormData): Promise<Retour> {
  const motDePasse = String(f.get("mot_de_passe") ?? "");
  if (motDePasse.length < 10) return { erreur: "Choisissez un mot de passe d'au moins 10 caractères." };
  if (motDePasse !== String(f.get("confirmation") ?? "")) return { erreur: "Les deux mots de passe ne sont pas identiques." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.auth.updateUser({ password: motDePasse });
  if (error) return { erreur: error.code === "same_password" ? "Choisissez un mot de passe différent de l'ancien." : "Le mot de passe n'a pas pu être changé. Redemandez un lien et réessayez." };
  redirect("/tableau-de-bord");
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
