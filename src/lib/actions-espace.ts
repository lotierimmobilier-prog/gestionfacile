"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

/**
 * Une demande de réparation faite par le locataire, avec son lien personnel (aucune connexion). C'est la base qui vérifie le lien, borne et nettoie
 * le texte, et limite le nombre de demandes ; ici on ne fait que relayer, et traduire sa réponse en message clair.
 */
export async function signalerProbleme(_: Retour, f: FormData): Promise<Retour> {
  const jeton = texte(f, "jeton");
  const { data, error } = await (await supabaseServeur()).rpc("deposer_demande_locataire", { p_jeton: jeton, p_titre: texte(f, "titre"), p_description: texte(f, "description") || null });
  if (error) { console.error("deposer_demande_locataire", error.code); return { erreur: "Votre demande n'a pas pu être envoyée. Réessayez dans un instant." }; }
  const r = data as { statut: string; message?: string } | null;
  if (r?.statut === "recu") { revalidatePath(`/espace/${jeton}`); return { info: "Votre demande est envoyée à votre bailleur. Vous pouvez suivre son avancement ci-dessous." }; }
  if (r?.statut === "invalide" || r?.statut === "trop") return { erreur: r.message ?? "Votre demande n'a pas pu être envoyée." };
  return { erreur: "Ce lien n'est plus valable. Demandez-en un nouveau à votre bailleur." };
}
