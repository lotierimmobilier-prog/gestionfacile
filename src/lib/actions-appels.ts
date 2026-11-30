"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { decalerMois, moisValide, organisationPourAppels } from "./appels-de-loyer";
import { peutGerer } from "./droits";
import { envoyerBailGroupe, type BilanGroupes, type LigneGroupe } from "./envoi-groupe";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

/**
 * Lance les appels de loyer du mois choisi pour les locations cochées : chaque locataire qui a une adresse e-mail reçoit un PDF avec la quittance du mois
 * qui s'achève (s'il a payé) puis l'appel de loyer, avec l'aide au logement prévisionnelle. Chaque envoi est tracé ; un envoi déjà réussi pour ce mois est
 * passé (on ne l'envoie pas deux fois par erreur).
 */
export async function lancerAppels(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  if (!peutGerer(c.role)) return { erreur: "Votre rôle ne permet pas d'envoyer les appels de loyer." };
  const mois = moisValide(String(f.get("mois") ?? ""));
  const baux = f.getAll("bail").map(String).filter((b) => /^[0-9a-f-]{36}$/i.test(b)).slice(0, 500);
  if (!mois) return { erreur: "Le mois choisi n'est pas valable." };
  if (baux.length === 0) return { erreur: "Cochez au moins une location." };
  const supabase = await supabaseServeur();
  const { data: ech, error } = await supabase.from("echeances").select("id, bail_id, periode_debut").in("bail_id", baux).eq("nature", "loyer").gte("periode_debut", decalerMois(mois, -1)).lte("periode_debut", mois);
  if (error) return { erreur: "Les loyers n'ont pas pu être lus. Réessayez dans un instant." };
  const { data: deja } = await supabase.from("envois_emails").select("bail_id, reference_id").in("bail_id", baux).eq("nature", "groupe").eq("statut", "envoye");
  const dejaEnvoyes = new Set((deja ?? []).map((x) => `${x.bail_id}:${x.reference_id}`));
  const { org, organisationId } = await organisationPourAppels(supabase);
  const bilan: BilanGroupes = { envoyes: 0, echecs: 0, nonConfigure: false };
  let passes = 0;
  const tracer = async (t: { bailId: string; echeanceId: string; destinataire: string; objet: string; reussi: boolean }) => {
    await supabase.rpc("tracer_envoi", { p_bail: t.bailId, p_nature: "groupe", p_reference: t.echeanceId, p_destinataire: t.destinataire, p_objet: t.objet, p_reussi: t.reussi });
  };
  for (const bail of baux) {
    const suivante = (ech ?? []).find((e) => e.bail_id === bail && e.periode_debut === mois);
    if (!suivante) { passes++; continue; }
    if (dejaEnvoyes.has(`${bail}:${suivante.id}`)) { passes++; continue; }
    // Le mois écoulé : l'échéance qui y commence, même si c'est une période au prorata (entrée le 29, sortie le 15…).
    const courante = (ech ?? []).filter((e) => e.bail_id === bail && (e.periode_debut as string).slice(0, 7) === decalerMois(mois, -1).slice(0, 7)).sort((a, b) => (b.periode_debut as string).localeCompare(a.periode_debut as string))[0];
    const l: LigneGroupe = { bail_id: bail, organisation_id: organisationId, echeance_courante: (courante?.id as string) ?? null, echeance_suivante: suivante.id as string };
    try { await envoyerBailGroupe(supabase, org, l, bilan, tracer); } catch (e) { bilan.echecs++; console.error("appels de loyer", e instanceof Error ? e.message : e); }
    if (bilan.nonConfigure) break;
  }
  revalidatePath("/", "layout");
  if (bilan.nonConfigure) return { erreur: "L'envoi d'e-mails n'est pas encore réglé sur le serveur : rien n'est parti. Téléchargez les aperçus PDF pour les remettre vous-même, en attendant." };
  const morceaux = [`${bilan.envoyes} courriel${bilan.envoyes > 1 ? "s" : ""} envoyé${bilan.envoyes > 1 ? "s" : ""}`];
  if (passes) morceaux.push(`${passes} location${passes > 1 ? "s" : ""} passée${passes > 1 ? "s" : ""} (déjà envoyée ou loyer pas encore appelé)`);
  if (bilan.echecs) return { erreur: `${morceaux.join(", ")}, ${bilan.echecs} échec${bilan.echecs > 1 ? "s" : ""}. Réessayez : seuls les échecs repartiront.` };
  return { info: `${morceaux.join(", ")}.` };
}
