"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServeur } from "./supabase/serveur";
import { contexte } from "./session";
import { lireErreur } from "./erreurs";
import { messageMontant, versCentimes } from "./saisie";
import { aujourdhuiParis } from "./dates";
import type { Retour } from "./actions-compte";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Crée un propriétaire et son mandat de gestion en une fois. */
export async function creerMandat(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  if (!texte(f, "nom")) return { erreur: "Indiquez le nom du propriétaire ou sa raison sociale." };
  if (!DATE.test(texte(f, "date_debut"))) return { erreur: "Indiquez la date de prise d'effet du mandat." };
  const taux = Number(texte(f, "taux").replace(",", "."));
  if (!(taux >= 0 && taux <= 30)) return { erreur: "Le taux d'honoraires se situe entre 0 et 30 %. Exemple : 7 ou 6,5." };
  const supabase = await supabaseServeur();
  const { data: proprietaire, error } = await supabase.rpc("creer_proprietaire", { p_org: organisation.id, p_donnees: {
    civilite: texte(f, "civilite"), prenom: texte(f, "prenom"), nom: texte(f, "nom"), email: texte(f, "email"),
    adresse: texte(f, "adresse"), code_postal: texte(f, "code_postal"), ville: texte(f, "ville") } });
  if (error) return { erreur: lireErreur(error).message };
  const { error: e2 } = await supabase.rpc("creer_mandat", { p_proprietaire: proprietaire, p_date_debut: texte(f, "date_debut"), p_taux: taux, p_tva: 20 });
  if (e2) return { erreur: lireErreur(e2).message };
  revalidatePath("/", "layout");
  return { info: "Le mandat est inscrit au registre." };
}

export async function rattacherLot(_: Retour, f: FormData): Promise<Retour> {
  if (!texte(f, "lot")) return { erreur: "Choisissez le logement à rattacher." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("rattacher_lot", { p_lot: texte(f, "lot"), p_mandat: texte(f, "mandat") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Logement rattaché au mandat." };
}

export async function validerCrg(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("valider_crg", { p_mandat: texte(f, "mandat"), p_debut: texte(f, "debut"), p_fin: texte(f, "fin") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  redirect("/crg");
}

export async function annulerCrg(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_crg", { p_crg: texte(f, "crg") });
  revalidatePath("/", "layout");
}

export async function encaisserDepot(_: Retour, f: FormData): Promise<Retour> {
  const montant = versCentimes(texte(f, "montant"));
  if (montant === null || montant <= 0) return { erreur: messageMontant(texte(f, "montant"), "Le dépôt de garantie doit être un montant positif.", "Indiquez le montant du dépôt reçu.") };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_depot_garantie", {
    p_bail: texte(f, "bail"), p_montant_cents: montant, p_date: texte(f, "date") || aujourdhuiParis(), p_mode: texte(f, "mode") || "virement" });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Dépôt de garantie enregistré." };
}

export async function creerContratGli(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  if (!texte(f, "assureur") || !texte(f, "numero")) return { erreur: "Indiquez l'assureur et le numéro du contrat." };
  const tauxGli = Number(texte(f, "taux").replace(",", "."));
  if (!(tauxGli > 0 && tauxGli <= 10)) return { erreur: "Le taux de cotisation se situe entre 0 et 10 %. Exemple : 2,5." };
  if (!DATE.test(texte(f, "date_debut"))) return { erreur: "Indiquez la date d'effet du contrat." };
  const marge = texte(f, "marge") ? Number(texte(f, "marge").replace(",", ".")) : 0;
  if (!(marge >= 0 && tauxGli + marge <= 15)) return { erreur: "La marge ne peut pas être négative, et le taux facturé (cotisation et marge) ne peut pas dépasser 15 %." };
  const supabase = await supabaseServeur();
  const { data: contrat, error } = await supabase.rpc("creer_contrat_gli", { p_org: organisation.id, p_assureur: texte(f, "assureur"), p_numero: texte(f, "numero"), p_taux: tauxGli, p_date_debut: texte(f, "date_debut") });
  if (error) return { erreur: lireErreur(error).message };
  if (marge > 0) {
    const m = await supabase.rpc("regler_marge_gli", { p_contrat: contrat as string, p_marge: marge });
    if (m.error) { revalidatePath("/", "layout"); return { erreur: `Contrat enregistré, mais la marge n'a pas pu l'être : ${lireErreur(m.error).message}` }; }
  }
  revalidatePath("/", "layout");
  return { info: "Contrat enregistré." };
}

/** Change la marge de l'agence pour les cotisations à venir ; celles déjà établies gardent la leur. */
export async function reglerMargeGli(_: Retour, f: FormData): Promise<Retour> {
  const marge = texte(f, "marge") ? Number(texte(f, "marge").replace(",", ".")) : 0;
  if (!(marge >= 0 && marge <= 15)) return { erreur: "Indiquez la marge en points de pourcentage. Exemple : 0,5." };
  const { error } = await (await supabaseServeur()).rpc("regler_marge_gli", { p_contrat: texte(f, "contrat"), p_marge: marge });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Marge enregistrée pour les prochaines cotisations." };
}

export async function adhererGli(_: Retour, f: FormData): Promise<Retour> {
  if (!texte(f, "bail")) return { erreur: "Choisissez la location à couvrir." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("adherer_gli", { p_bail: texte(f, "bail"), p_contrat: texte(f, "contrat"), p_date: texte(f, "date") || aujourdhuiParis() });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Location couverte." };
}

export async function resilierGli(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("resilier_gli", { p_bail: texte(f, "bail"), p_date: aujourdhuiParis() });
  revalidatePath("/", "layout");
}

export async function validerCotisationGli(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("valider_cotisation_gli", { p_contrat: texte(f, "contrat"), p_mois: texte(f, "mois") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  redirect("/assurances");
}

export async function payerCotisationGli(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("payer_cotisation_gli", { p_cotisation: texte(f, "cotisation"), p_date: texte(f, "date") || aujourdhuiParis() });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Cotisation payée." };
}

export async function annulerCotisationGli(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_cotisation_gli", { p_cotisation: texte(f, "cotisation") });
  revalidatePath("/", "layout");
}

/** Corrige l'identité ou les coordonnées d'un propriétaire (mandant). Les règles d'accès de la base décident qui le peut. */
export async function modifierProprietaire(_: Retour, f: FormData): Promise<Retour> {
  const nom = texte(f, "nom"), email = texte(f, "email").toLowerCase();
  if (!nom) return { erreur: "Indiquez le nom du propriétaire ou sa raison sociale." };
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { erreur: "Cette adresse e-mail n'est pas valide. Exemple : camille.durand@exemple.fr" };
  const codePostal = texte(f, "code_postal");
  if (codePostal && !/^\d{5}$/.test(codePostal)) return { erreur: "Le code postal comporte 5 chiffres." };
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.from("proprietaires").update({
    civilite: texte(f, "civilite") || null, prenom: texte(f, "prenom"), nom, email: email || null, telephone: texte(f, "telephone") || null,
    adresse: texte(f, "adresse") || null, code_postal: codePostal || null, ville: texte(f, "ville") || null,
  }).eq("id", texte(f, "proprietaire")).select("id");
  if (error) return { erreur: lireErreur(error).message };
  if (!data?.length) return { erreur: "Votre rôle ne permet pas cette action." };
  revalidatePath("/", "layout");
  return { info: "Propriétaire mis à jour." };
}
