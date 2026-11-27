"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServeur } from "./supabase/serveur";
import { contexte } from "./session";
import { lireErreur } from "./erreurs";
import { versCentimes } from "./saisie";
import { aujourdhuiParis } from "./dates";
import type { Retour } from "./actions-compte";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

export async function creerLocation(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  const lot = texte(f, "lot");
  if (!lot) return { erreur: "Choisissez le logement loué." };
  if (!texte(f, "nom")) return { erreur: "Indiquez le nom du locataire." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte(f, "date_debut"))) return { erreur: "Indiquez la date d'entrée du locataire." };
  const loyer = versCentimes(texte(f, "loyer"));
  const charges = texte(f, "charges") ? versCentimes(texte(f, "charges")) : 0;
  const depot = texte(f, "depot") ? versCentimes(texte(f, "depot")) : 0;
  if (loyer === null) return { erreur: "Le loyer n'est pas un montant lisible. Exemple : 650 ou 650,50." };
  if (charges === null) return { erreur: "Les charges ne sont pas un montant lisible." };
  if (depot === null) return { erreur: "Le dépôt de garantie n'est pas un montant lisible." };
  const jour = Number.parseInt(texte(f, "jour_echeance") || "1", 10);
  if (!(jour >= 1 && jour <= 28)) return { erreur: "Le jour d'échéance est compris entre 1 et 28." };

  const supabase = await supabaseServeur();
  const { data: bail, error } = await supabase.rpc("creer_location", {
    p_org: organisation.id, p_lot: lot,
    p_locataire: { civilite: texte(f, "civilite") || null, prenom: texte(f, "prenom"), nom: texte(f, "nom"), email: texte(f, "email"), telephone: texte(f, "telephone") },
    p_bail: { type: texte(f, "type"), date_debut: texte(f, "date_debut"), loyer_cents: loyer, charges_cents: charges,
      mode_charges: texte(f, "mode_charges") || "provision", jour_echeance: jour, depot_garantie_cents: depot },
  });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  redirect(`/locations/${bail}`);
}

/** Encaisse un montant libre, ou le reste dû d'une échéance (« payé en totalité »). */
export async function encaisser(_: Retour, f: FormData): Promise<Retour> {
  const montant = versCentimes(texte(f, "montant"));
  if (montant === null || montant <= 0) return { erreur: "Indiquez le montant reçu. Exemple : 650 ou 650,50." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_paiement", {
    p_bail: texte(f, "bail"), p_montant_cents: montant, p_date: texte(f, "date") || aujourdhuiParis(),
    p_mode: texte(f, "mode") || "virement", p_payeur: texte(f, "payeur") || "locataire", p_note: texte(f, "note") || null,
  });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Paiement enregistré." };
}

export async function annulerPaiement(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_paiement", { p_paiement: texte(f, "paiement"), p_motif: texte(f, "motif") || null });
  revalidatePath("/", "layout");
}

export async function terminerBail(_: Retour, f: FormData): Promise<Retour> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte(f, "date_fin"))) return { erreur: "Indiquez la date de sortie du locataire." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("terminer_bail", { p_bail: texte(f, "bail"), p_date_fin: texte(f, "date_fin") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "La date de sortie est enregistrée. Les loyers sont arrêtés à cette date." };
}

export async function appliquerRevision(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const trimestre = Number.parseInt(texte(f, "trimestre"), 10);
  const { error } = await supabase.rpc("appliquer_revision", { p_bail: texte(f, "bail"), p_trimestre: Number.isFinite(trimestre) ? trimestre : null });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Le loyer est révisé. Le nouveau montant s'applique aux prochains loyers." };
}

/** Applique d'un coup toutes les révisions possibles du compte ; celles qui sont bloquées restent à traiter une à une. */
export async function appliquerToutesLesRevisions(): Promise<Retour> {
  const { organisation } = await contexte();
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("revisions_a_faire").select("bail_id").eq("organisation_id", organisation.id);
  let faites = 0, bloquees = 0;
  for (const { bail_id } of data ?? []) {
    const { error } = await supabase.rpc("appliquer_revision", { p_bail: bail_id, p_trimestre: null });
    if (error) bloquees += 1; else faites += 1;
  }
  revalidatePath("/", "layout");
  if (faites === 0) return { erreur: "Aucune révision n'a pu être appliquée automatiquement. Ouvrez chaque location pour voir ce qui la bloque." };
  return { info: `${faites} révision${faites > 1 ? "s appliquées" : " appliquée"}${bloquees ? `, ${bloquees} à traiter une à une` : ""}.` };
}

export async function annulerRevision(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_revision", { p_revision: texte(f, "revision") });
  revalidatePath("/", "layout");
}

export async function appliquerRegularisation(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("appliquer_regularisation", { p_bail: texte(f, "bail"), p_debut: texte(f, "debut"), p_fin: texte(f, "fin") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  // Retour à la fiche sans la période dans l'adresse : l'aperçu n'a plus lieu d'être, l'historique montre le résultat.
  redirect(`/locations/${texte(f, "bail")}#charges`);
}

export async function annulerRegularisation(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_regularisation", { p_regularisation: texte(f, "regularisation") });
  revalidatePath("/", "layout");
}

export async function enregistrerRelance(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_relance", { p_bail: texte(f, "bail") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  redirect(`/locations/${texte(f, "bail")}#relances`);
}
