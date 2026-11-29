"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { CATEGORIES, verifierPdf } from "./depot-pdf";
import { photoEnPdf } from "./photo-pdf";
import { envoyerCourriel } from "./courriel-envoi";
import { lireErreur } from "./erreurs";
import { dejaAnnonce, preparerNotification } from "./notification-document";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

/**
 * Dépose un PDF léger, ou une photo (convertie en PDF compact). Le fichier est contrôlé ici (type, taille, contenu actif) puis encore par la base
 * (espace de l'offre).
 */
export async function ajouterDocument(_: Retour, f: FormData): Promise<Retour> {
  const fichier = f.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) return { erreur: "Choisissez le fichier à déposer : un PDF ou une photo." };
  const categorie = texte(f, "categorie");
  if (!CATEGORIES.some((c) => c.code === categorie)) return { erreur: "Choisissez le type de document." };
  let octets: Uint8Array = new Uint8Array(await fichier.arrayBuffer());
  let nomBrut = fichier.name;
  // Une photo devient un PDF d'une page, puis suit exactement le même contrôle qu'un PDF déposé.
  if (fichier.type.startsWith("image/")) {
    const photo = await photoEnPdf(octets, fichier.type, fichier.name);
    if (!photo.ok) return { erreur: photo.erreur };
    octets = photo.octets; nomBrut = photo.nom;
  }
  const verdict = verifierPdf(octets, nomBrut);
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

/**
 * Montre ou retire un document dans l'espace du locataire. Immédiat. Au partage, le locataire en est prévenu par e-mail (une seule
 * fois par document) s'il a une adresse : le partage ne dépend jamais de l'envoi, un e-mail qui ne part pas ne l'annule pas.
 */
export async function partagerDocument(f: FormData) {
  const supabase = await supabaseServeur();
  const id = texte(f, "document"), partage = f.get("visible") === "oui";
  const { error } = await supabase.rpc("partager_document", { p_id: id, p_visible: partage });
  if (error) console.error("partager_document", error.code);
  else if (partage) await prevenirLocataire(supabase, id);
  revalidatePath("/", "layout");
}

async function prevenirLocataire(supabase: Awaited<ReturnType<typeof supabaseServeur>>, documentId: string) {
  try {
    if (await dejaAnnonce(supabase, documentId)) return;
    const c = await contexte();
    const bailleur = c.marque?.raison_sociale || c.organisation.nom;
    const n = await preparerNotification(supabase, documentId, bailleur);
    if (!n) return;
    const envoi = await envoyerCourriel({ ...n.message, a: n.a, bailleur, repondreA: c.marque?.email_contact || c.email });
    if (envoi.nonConfigure) return; // l'envoi d'e-mails n'est pas encore réglé : rien n'est tracé, le passage de nuit s'en chargera
    await supabase.rpc("tracer_envoi", { p_bail: n.bailId, p_nature: "document", p_reference: documentId, p_destinataire: n.a, p_objet: n.message.objet, p_reussi: envoi.reussi });
  } catch (e) {
    console.error("annonce du document au locataire", e instanceof Error ? e.message : e);
  }
}

export async function supprimerDocument(f: FormData) {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("supprimer_document", { p_id: texte(f, "document") });
  if (error) console.error("supprimer_document", error.code);
  revalidatePath("/", "layout");
}
