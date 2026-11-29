"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { lireErreur } from "./erreurs";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();
const ou_null = (f: FormData, cle: string) => texte(f, cle) || null;

function ligne(f: FormData): { erreur: string } | { ligne: Record<string, string | null> } {
  if (!texte(f, "nom")) return { erreur: "Donnez un nom à cet immeuble." };
  const cp = texte(f, "code_postal");
  if (cp && !/^\d{5}$/.test(cp)) return { erreur: "Le code postal comporte 5 chiffres." };
  return { ligne: { nom: texte(f, "nom"), adresse: ou_null(f, "adresse"), code_postal: cp || null, ville: ou_null(f, "ville"), notes: ou_null(f, "notes") } };
}

export async function ajouterImmeuble(_: Retour, f: FormData): Promise<Retour> {
  const v = ligne(f);
  if ("erreur" in v) return v;
  const { organisation } = await contexte();
  const { error } = await (await supabaseServeur()).from("immeubles").insert({ organisation_id: organisation.id, ...v.ligne });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Immeuble ajouté. Rattachez-lui ses logements depuis leur fiche." };
}

export async function modifierImmeuble(_: Retour, f: FormData): Promise<Retour> {
  const v = ligne(f);
  if ("erreur" in v) return v;
  const { error } = await (await supabaseServeur()).from("immeubles").update(v.ligne).eq("id", texte(f, "id"));
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Immeuble enregistré." };
}

/** Supprime l'immeuble ; ses logements sont conservés, simplement détachés. */
export async function supprimerImmeuble(f: FormData) {
  const { error } = await (await supabaseServeur()).from("immeubles").delete().eq("id", texte(f, "id"));
  if (error) console.error("supprimer_immeuble", error.code);
  revalidatePath("/", "layout");
}

/** Rattache un logement à un immeuble (ou le détache avec une valeur vide), depuis la liste de l'immeuble. */
export async function rattacherLogement(f: FormData) {
  const { error } = await (await supabaseServeur()).from("lots").update({ immeuble_id: texte(f, "immeuble") || null }).eq("id", texte(f, "lot"));
  if (error) console.error("rattacher_logement", error.code);
  revalidatePath("/", "layout");
}
