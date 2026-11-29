"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { deposerDocument } from "./depot-document";
import { envoyerCourriel } from "./courriel-envoi";
import { dejaAnnonce, preparerNotification } from "./notification-document";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

/** Dépose un PDF léger, ou une photo (convertie en PDF compact), rangé dans l'espace de documents. */
export async function ajouterDocument(_: Retour, f: FormData): Promise<Retour> {
  // « bail:<id> », « lot:<id> » ou vide : à quoi le document se rattache.
  const [genre, id] = texte(f, "rattachement").split(":");
  const depot = await deposerDocument(f, { bail: genre === "bail" ? id : null, lot: genre === "lot" ? id : null });
  if (!depot.ok) return { erreur: depot.erreur };
  revalidatePath("/", "layout");
  return { info: `« ${depot.nom} » est déposé.` };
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
