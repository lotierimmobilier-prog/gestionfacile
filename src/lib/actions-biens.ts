"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServeur } from "./supabase/serveur";
import { contexte } from "./session";
import { lireErreur } from "./erreurs";
import type { Retour } from "./actions-compte";
import type { StatutLot } from "./types";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

export async function ajouterLot(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  const designation = texte(f, "designation");
  if (!designation) return { erreur: "Donnez un nom à ce logement, par exemple « T2 rue des Lilas »." };
  const codePostal = texte(f, "code_postal");
  if (codePostal && !/^\d{5}$/.test(codePostal)) return { erreur: "Le code postal comporte 5 chiffres." };

  const supabase = await supabaseServeur();
  const { error } = await supabase.from("lots").insert({
    organisation_id: organisation.id, designation,
    adresse: texte(f, "adresse") || null, code_postal: codePostal || null, ville: texte(f, "ville") || null,
  });
  if (error) {
    const lue = lireErreur(error);
    // 3e lot sur un compte gratuit : la base refuse, on présente les offres.
    if (lue.versAbonnement) redirect("/abonnement?motif=limite");
    return { erreur: lue.message };
  }
  revalidatePath("/", "layout");
  return { info: `« ${designation} » est ajouté.` };
}

export async function changerStatut(f: FormData) {
  const supabase = await supabaseServeur();
  const { error } = await supabase.from("lots").update({ statut: texte(f, "statut") as StatutLot }).eq("id", texte(f, "id"));
  if (error && lireErreur(error).versAbonnement) redirect("/abonnement?motif=limite");
  revalidatePath("/", "layout");
}

export async function supprimerExemple() {
  const { organisation } = await contexte();
  const supabase = await supabaseServeur();
  await supabase.rpc("supprimer_exemple", { p_org: organisation.id });
  revalidatePath("/", "layout");
}
