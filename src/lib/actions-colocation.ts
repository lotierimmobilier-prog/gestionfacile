"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { partsEgales, pourcentVersBp } from "./colocation";
import { lireErreur } from "./erreurs";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

export async function ajouterColocataire(_: Retour, f: FormData): Promise<Retour> {
  if (!texte(f, "nom")) return { erreur: "Indiquez le nom du colocataire." };
  const email = texte(f, "email").toLowerCase();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { erreur: "Cette adresse e-mail n'est pas valable." };
  const { error } = await (await supabaseServeur()).rpc("ajouter_colocataire", { p_bail: texte(f, "bail"), p_locataire: { prenom: texte(f, "prenom"), nom: texte(f, "nom"), email, telephone: texte(f, "telephone") } });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Colocataire ajouté au bail. La répartition du loyer est à refaire : elle a été effacée." };
}

export async function retirerColocataire(f: FormData) {
  const { error } = await (await supabaseServeur()).rpc("retirer_colocataire", { p_bail: texte(f, "bail"), p_locataire: texte(f, "locataire") });
  if (error) console.error("retirer_colocataire", error.code);
  revalidatePath("/", "layout");
}

/** Enregistre la répartition saisie en pourcentages (un champ « part_<identifiant> » par colocataire). La base vérifie que la somme fait exactement 100 %. */
export async function enregistrerRepartition(_: Retour, f: FormData): Promise<Retour> {
  const parts: { locataire_id: string; bp: number }[] = [];
  for (const [cle, valeur] of f.entries()) {
    if (!cle.startsWith("part_")) continue;
    const bp = pourcentVersBp(String(valeur));
    if (bp === null) return { erreur: "Une part n'est pas lisible. Exemple : 40 ou 33,33." };
    parts.push({ locataire_id: cle.slice(5), bp });
  }
  if (parts.reduce((s, p) => s + p.bp, 0) !== 10000) return { erreur: "Les parts doivent totaliser exactement 100 %. Le bouton « Répartir également » évite les écarts d'arrondi." };
  const { error } = await (await supabaseServeur()).rpc("regler_quotes_parts", { p_bail: texte(f, "bail"), p_parts: parts });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Répartition enregistrée." };
}

export async function repartirEgalement(f: FormData) {
  const ids = f.getAll("locataire").map(String);
  if (ids.length < 2) return;
  const bps = partsEgales(ids.length);
  const { error } = await (await supabaseServeur()).rpc("regler_quotes_parts", { p_bail: texte(f, "bail"), p_parts: ids.map((id, i) => ({ locataire_id: id, bp: bps[i] })) });
  if (error) console.error("repartir_egalement", error.code);
  revalidatePath("/", "layout");
}

export async function effacerRepartition(f: FormData) {
  const { error } = await (await supabaseServeur()).rpc("regler_quotes_parts", { p_bail: texte(f, "bail"), p_parts: null });
  if (error) console.error("effacer_repartition", error.code);
  revalidatePath("/", "layout");
}
