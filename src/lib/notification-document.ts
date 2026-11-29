import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adresseDe } from "@/components/logements";
import { libelleCategorie } from "./depot-pdf";
import { courrielDocumentPartage, type Courriel } from "./courriel";

/** Ce qu'il faut pour annoncer un document partagé : à qui, et le message. Null s'il n'y a rien à envoyer (non partagé, locataire sans e-mail). */
export async function preparerNotification(client: SupabaseClient, documentId: string, bailleur: string): Promise<{ bailId: string; organisationId: string; a: string; message: Courriel } | null> {
  const { data: d } = await client.from("documents").select("id, nom, categorie, bail_id, organisation_id, visible_locataire").eq("id", documentId).maybeSingle();
  if (!d?.visible_locataire || !d.bail_id) return null;
  const { data: b } = await client.from("baux").select("lots(designation, adresse, code_postal, ville), bail_parties(locataires(email))").eq("id", d.bail_id).maybeSingle();
  if (!b) return null;
  const lot = (b as unknown as { lots: { designation: string; adresse: string | null; code_postal: string | null; ville: string | null } }).lots;
  const locataires = (b as unknown as { bail_parties: { locataires: { email: string | null } }[] }).bail_parties.map((p) => p.locataires);
  const a = locataires.find((x) => x.email?.trim())?.email?.trim().toLowerCase();
  if (!a) return null;
  const message = courrielDocumentPartage({ bailleur, logement: adresseDe(lot) || lot.designation, nomDocument: d.nom as string, categorie: libelleCategorie(d.categorie as string) });
  return { bailId: d.bail_id as string, organisationId: d.organisation_id as string, a, message };
}

/** Vrai si ce document a déjà été annoncé : une annonce par document, jamais deux. */
export async function dejaAnnonce(client: SupabaseClient, documentId: string): Promise<boolean> {
  const { count } = await client.from("envois_emails").select("*", { count: "exact", head: true }).eq("reference_id", documentId).eq("nature", "document").eq("statut", "envoye");
  return (count ?? 0) > 0;
}
