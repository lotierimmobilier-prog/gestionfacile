"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { CATEGORIES, verifierPdf } from "./depot-pdf";
import { lireErreur } from "./erreurs";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

/** Dépose un PDF léger. Le fichier est contrôlé ici (type, taille, contenu actif) puis encore par la base (espace de l'offre). */
export async function ajouterDocument(_: Retour, f: FormData): Promise<Retour> {
  const fichier = f.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) return { erreur: "Choisissez le fichier PDF à déposer." };
  const categorie = texte(f, "categorie");
  if (!CATEGORIES.some((c) => c.code === categorie)) return { erreur: "Choisissez le type de document." };
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const verdict = verifierPdf(octets, fichier.name);
  if (!verdict.ok) return { erreur: verdict.erreur };
  // « bail:<id> », « lot:<id> » ou vide : à quoi le document se rattache.
  const [genre, id] = texte(f, "rattachement").split(":");
  const { organisation } = await contexte();
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("ajouter_document", {
    p_org: organisation.id, p_nom: verdict.nom, p_categorie: categorie, p_bail: genre === "bail" ? id : null, p_lot: genre === "lot" ? id : null,
    p_base64: Buffer.from(octets).toString("base64"), p_empreinte: verdict.empreinte, p_partage: f.get("partage") === "on",
  });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: `« ${verdict.nom} » est déposé.` };
}

/** Montre ou retire un document dans l'espace du locataire. Immédiat. */
export async function partagerDocument(f: FormData) {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("partager_document", { p_id: texte(f, "document"), p_visible: f.get("visible") === "oui" });
  if (error) console.error("partager_document", error.code);
  revalidatePath("/", "layout");
}

export async function supprimerDocument(f: FormData) {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("supprimer_document", { p_id: texte(f, "document") });
  if (error) console.error("supprimer_document", error.code);
  revalidatePath("/", "layout");
}
