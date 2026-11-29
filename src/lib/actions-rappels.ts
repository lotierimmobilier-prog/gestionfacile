"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { lireErreur } from "./erreurs";
import { REPETITIONS } from "./rappels";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

export async function ajouterRappel(_: Retour, f: FormData): Promise<Retour> {
  if (!texte(f, "titre")) return { erreur: "Décrivez la tâche en quelques mots." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte(f, "echeance"))) return { erreur: "Indiquez la date d'échéance." };
  if (!REPETITIONS.some((r) => r.code === texte(f, "repetition"))) return { erreur: "Choisissez la répétition." };
  const { organisation } = await contexte();
  const { error } = await (await supabaseServeur()).from("rappels").insert({
    organisation_id: organisation.id, titre: texte(f, "titre"), echeance: texte(f, "echeance"), repetition: texte(f, "repetition"),
    lot_id: texte(f, "lot") || null, notes: texte(f, "notes") || null,
  });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Tâche ajoutée." };
}

/** Coche une tâche ; si elle se répète, la suivante est créée par la base. */
export async function terminerRappel(f: FormData) {
  const { error } = await (await supabaseServeur()).rpc("terminer_rappel", { p_id: texte(f, "id") });
  if (error) console.error("terminer_rappel", error.code);
  revalidatePath("/", "layout");
}

export async function supprimerRappel(f: FormData) {
  const { error } = await (await supabaseServeur()).from("rappels").delete().eq("id", texte(f, "id"));
  if (error) console.error("supprimer_rappel", error.code);
  revalidatePath("/", "layout");
}
