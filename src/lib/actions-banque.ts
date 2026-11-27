"use server";

import { revalidatePath } from "next/cache";
import { supabaseServeur } from "./supabase/serveur";
import { contexte } from "./session";
import { lireErreur } from "./erreurs";
import { chiffrer } from "./chiffrement";
import { ibanValide, normaliserIban } from "./iban";
import type { Retour } from "./actions-compte";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Contrôle l'IBAN saisi, puis le chiffre : il ne quitte jamais le serveur en clair. */
function preparerIban(saisie: string): { chiffre: string; fin: string } | null {
  if (!ibanValide(saisie)) return null;
  const iban = normaliserIban(saisie);
  return { chiffre: chiffrer(iban), fin: iban.slice(-4) };
}
const IBAN_REFUSE = "Cet IBAN n'est pas valide. Vérifiez-le sur le relevé d'identité bancaire.";

export async function enregistrerCompteAgence(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  const iban = preparerIban(texte(f, "iban"));
  if (!texte(f, "titulaire")) return { erreur: "Indiquez le titulaire du compte." };
  if (!iban) return { erreur: IBAN_REFUSE };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_coordonnees_bancaires", {
    p_org: organisation.id, p_titulaire: texte(f, "titulaire"), p_iban_chiffre: iban.chiffre, p_iban_fin: iban.fin, p_ics: texte(f, "ics") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Compte bancaire enregistré." };
}

export async function enregistrerMandatSepa(_: Retour, f: FormData): Promise<Retour> {
  const iban = preparerIban(texte(f, "iban"));
  if (!texte(f, "titulaire")) return { erreur: "Indiquez le titulaire du compte à prélever." };
  if (!iban) return { erreur: IBAN_REFUSE };
  if (!DATE.test(texte(f, "date_signature"))) return { erreur: "Indiquez la date de signature du mandat de prélèvement." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_mandat_sepa", {
    p_bail: texte(f, "bail"), p_titulaire: texte(f, "titulaire"), p_iban_chiffre: iban.chiffre, p_iban_fin: iban.fin, p_date_signature: texte(f, "date_signature") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Mandat de prélèvement enregistré." };
}

export async function enregistrerIbanProprietaire(_: Retour, f: FormData): Promise<Retour> {
  const iban = preparerIban(texte(f, "iban"));
  if (!iban) return { erreur: IBAN_REFUSE };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_iban_proprietaire", { p_proprietaire: texte(f, "proprietaire"), p_iban_chiffre: iban.chiffre, p_iban_fin: iban.fin });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "IBAN du propriétaire enregistré." };
}

export async function preparerOrdre(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  if (!DATE.test(texte(f, "date"))) return { erreur: "Indiquez la date d'exécution." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc(texte(f, "type") === "virement" ? "creer_ordre_virements" : "creer_ordre_prelevements", { p_org: organisation.id, p_date: texte(f, "date") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "L'ordre est prêt : téléchargez le fichier et déposez-le sur le site de votre banque." };
}

export async function comptabiliserOrdre(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("comptabiliser_ordre", { p_ordre: texte(f, "ordre") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Ordre comptabilisé." };
}

export async function annulerOrdre(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_ordre", { p_ordre: texte(f, "ordre") });
  revalidatePath("/", "layout");
}
