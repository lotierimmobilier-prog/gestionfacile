"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { STATUTS_CANDIDAT } from "./candidats";
import { lireErreur } from "./erreurs";
import { versCentimes } from "./saisie";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();
const ou_null = (f: FormData, cle: string) => texte(f, cle) || null;

function ligne(f: FormData): { erreur: string } | { ligne: Record<string, string | number | null> } {
  if (!texte(f, "nom")) return { erreur: "Indiquez le nom du candidat." };
  const email = texte(f, "email").toLowerCase();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { erreur: "Cette adresse e-mail n'est pas valable." };
  if (texte(f, "date_visite") && !/^\d{4}-\d{2}-\d{2}$/.test(texte(f, "date_visite"))) return { erreur: "La date de visite n'est pas valable." };
  let revenus: number | null = null;
  if (texte(f, "revenus")) {
    revenus = versCentimes(texte(f, "revenus"));
    if (revenus === null) return { erreur: "Les revenus ne sont pas lisibles. Exemple : 2800 ou 2 800,50." };
  }
  return { ligne: { prenom: texte(f, "prenom"), nom: texte(f, "nom"), email: email || null, telephone: ou_null(f, "telephone"), date_visite: ou_null(f, "date_visite"), revenus_mensuels_cents: revenus, notes: ou_null(f, "notes") } };
}

export async function ajouterCandidat(_: Retour, f: FormData): Promise<Retour> {
  const v = ligne(f);
  if ("erreur" in v) return v;
  if (!texte(f, "lot")) return { erreur: "Choisissez le logement concerné." };
  const { organisation } = await contexte();
  const { error } = await (await supabaseServeur()).from("candidats").insert({ organisation_id: organisation.id, lot_id: texte(f, "lot"), statut: texte(f, "date_visite") ? "visite" : "nouveau", ...v.ligne });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Candidat ajouté." };
}

export async function modifierCandidat(_: Retour, f: FormData): Promise<Retour> {
  const v = ligne(f);
  if ("erreur" in v) return v;
  const { error } = await (await supabaseServeur()).from("candidats").update(v.ligne).eq("id", texte(f, "id"));
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Candidat enregistré." };
}

export async function changerStatutCandidat(f: FormData) {
  const statut = texte(f, "statut");
  if (!STATUTS_CANDIDAT.some((s) => s.code === statut)) return;
  const { error } = await (await supabaseServeur()).from("candidats").update({ statut }).eq("id", texte(f, "id"));
  if (error) console.error("changer_statut_candidat", error.code);
  revalidatePath("/", "layout");
}

/** Efface le candidat et ses données : à sa demande, ou dès que le dossier est clos. */
export async function supprimerCandidat(f: FormData) {
  const { error } = await (await supabaseServeur()).from("candidats").delete().eq("id", texte(f, "id"));
  if (error) console.error("supprimer_candidat", error.code);
  revalidatePath("/", "layout");
}
