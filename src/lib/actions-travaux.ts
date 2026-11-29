"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Retour } from "./actions-compte";
import { deposerDocument } from "./depot-document";
import { lireErreur } from "./erreurs";
import { versCentimes } from "./saisie";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";
import { CATEGORIES_CONTACT, NATURES_TRAVAUX, STATUTS_TRAVAUX } from "./travaux";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();
const ou_null = (f: FormData, cle: string) => texte(f, cle) || null;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// ── Carnet d'adresses ──────────────────────────────────────────────────────────────────────────────────

function ligneContact(f: FormData): { erreur: string } | { ligne: Record<string, string | null> } {
  if (!texte(f, "nom")) return { erreur: "Indiquez le nom du contact." };
  if (!CATEGORIES_CONTACT.some((c) => c.code === texte(f, "categorie"))) return { erreur: "Choisissez le type de contact." };
  const email = texte(f, "email").toLowerCase();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { erreur: "Cette adresse e-mail n'est pas valable." };
  return { ligne: { nom: texte(f, "nom"), categorie: texte(f, "categorie"), societe: ou_null(f, "societe"), telephone: ou_null(f, "telephone"), email: email || null, adresse: ou_null(f, "adresse"), notes: ou_null(f, "notes") } };
}

export async function ajouterContact(_: Retour, f: FormData): Promise<Retour> {
  const v = ligneContact(f);
  if ("erreur" in v) return v;
  const { organisation } = await contexte();
  const { error } = await (await supabaseServeur()).from("contacts").insert({ organisation_id: organisation.id, ...v.ligne });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/carnet");
  return { info: "Contact ajouté au carnet." };
}

export async function modifierContact(_: Retour, f: FormData): Promise<Retour> {
  const v = ligneContact(f);
  if ("erreur" in v) return v;
  const { error } = await (await supabaseServeur()).from("contacts").update(v.ligne).eq("id", texte(f, "id"));
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Contact enregistré." };
}

export async function supprimerContact(f: FormData) {
  const { error } = await (await supabaseServeur()).from("contacts").delete().eq("id", texte(f, "id"));
  if (error) console.error("supprimer_contact", error.code);
  revalidatePath("/", "layout");
}

// ── Travaux et interventions ───────────────────────────────────────────────────────────────────────────

function ligneIntervention(f: FormData): { erreur: string } | { ligne: Record<string, string | number | null> } {
  if (!texte(f, "titre")) return { erreur: "Décrivez l'intervention en quelques mots." };
  if (!NATURES_TRAVAUX.some((n) => n.code === texte(f, "nature"))) return { erreur: "Choisissez la nature de l'intervention." };
  if (texte(f, "date_prevue") && !DATE.test(texte(f, "date_prevue"))) return { erreur: "La date prévue n'est pas valable." };
  if (texte(f, "date_realisee") && !DATE.test(texte(f, "date_realisee"))) return { erreur: "La date de réalisation n'est pas valable." };
  let cout: number | null = null;
  if (texte(f, "cout")) {
    cout = versCentimes(texte(f, "cout"));
    if (cout === null) return { erreur: "Le coût n'est pas lisible. Exemple : 180 ou 180,50." };
  }
  return { ligne: { titre: texte(f, "titre"), description: ou_null(f, "description"), nature: texte(f, "nature"), contact_id: ou_null(f, "contact"),
    date_prevue: ou_null(f, "date_prevue"), date_realisee: ou_null(f, "date_realisee"), cout_cents: cout } };
}

/** Crée l'intervention puis ouvre sa fiche, pour y ajouter tout de suite photos et factures. */
export async function ajouterIntervention(_: Retour, f: FormData): Promise<Retour> {
  const v = ligneIntervention(f);
  if ("erreur" in v) return v;
  if (!texte(f, "lot")) return { erreur: "Choisissez le logement concerné." };
  const { organisation } = await contexte();
  const { data, error } = await (await supabaseServeur()).from("interventions").insert({ organisation_id: organisation.id, lot_id: texte(f, "lot"), ...v.ligne }).select("id").single();
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/travaux");
  redirect(`/travaux/${data.id}`);
}

export async function modifierIntervention(_: Retour, f: FormData): Promise<Retour> {
  const v = ligneIntervention(f);
  if ("erreur" in v) return v;
  const statut = texte(f, "statut");
  if (!STATUTS_TRAVAUX.some((s) => s.code === statut)) return { erreur: "Choisissez l'état de l'intervention." };
  const { error } = await (await supabaseServeur()).from("interventions").update({ ...v.ligne, statut }).eq("id", texte(f, "id"));
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Intervention enregistrée." };
}

export async function changerEtatIntervention(f: FormData) {
  const statut = texte(f, "statut");
  if (!STATUTS_TRAVAUX.some((s) => s.code === statut)) return;
  const { error } = await (await supabaseServeur()).from("interventions").update({ statut }).eq("id", texte(f, "id"));
  if (error) console.error("changer_etat_intervention", error.code);
  revalidatePath("/", "layout");
}

export async function supprimerIntervention(f: FormData) {
  const { error } = await (await supabaseServeur()).from("interventions").delete().eq("id", texte(f, "id"));
  if (error) { console.error("supprimer_intervention", error.code); return; }
  revalidatePath("/", "layout");
  redirect("/travaux");
}

/** Photo ou facture déposée sur la fiche : rangée dans l'espace de documents, au logement, et rattachée à l'intervention. */
export async function ajouterPieceIntervention(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { data: i } = await supabase.from("interventions").select("id, lot_id").eq("id", texte(f, "intervention")).maybeSingle();
  if (!i) return { erreur: "Cette intervention n'existe pas." };
  const depot = await deposerDocument(f, { lot: i.lot_id as string });
  if (!depot.ok) return { erreur: depot.erreur };
  const { error } = await supabase.rpc("rattacher_document_intervention", { p_document: depot.id, p_intervention: i.id });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: `« ${depot.nom} » est ajouté à l'intervention.` };
}
