"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { adresseValable, courrielDecompte, courrielQuittance, courrielRelance, courrielRevision } from "./courriel";
import { envoyerCourriel } from "./courriel-envoi";
import { pdfDecompte, pdfQuittance, pdfRelance, pdfRevision } from "./documents";
import { lireErreur } from "./erreurs";

/** Envoie une quittance, un reçu ou une lettre de relance au locataire, et garde la trace de l'envoi. */
export async function envoyerDocument(_: Retour, f: FormData): Promise<Retour> {
  const bail = String(f.get("bail") ?? ""), a = String(f.get("destinataire") ?? "").trim().toLowerCase();
  const [nature, reference] = String(f.get("document") ?? "").split(":");
  if (!reference || !["quittance", "relance", "revision", "decompte"].includes(nature)) return { erreur: "Choisissez le document à envoyer." };
  if (!adresseValable(a)) return { erreur: "Indiquez l'adresse e-mail du locataire. Exemple : camille.durand@exemple.fr" };

  const q = nature === "quittance" ? await pdfQuittance(bail, reference) : null;
  const r = nature === "relance" ? await pdfRelance(bail, reference) : null;
  const v = nature === "revision" ? await pdfRevision(bail, reference) : null;
  const x = nature === "decompte" ? await pdfDecompte(bail, reference) : null;
  const d = q ?? r ?? v ?? x;
  if (!d) return { erreur: "Ce document est introuvable." };
  const message = q
    ? courrielQuittance({ bailleur: q.bailleur.nom, logement: q.logement, periodeDebut: q.echeance.periode_debut, periodeFin: q.echeance.periode_fin, quittance: q.echeance.statut === "paye" })
    : r ? courrielRelance({ bailleur: r.bailleur.nom, logement: r.logement, titre: r.titre, resteCents: r.relance.reste_cents })
    : v ? courrielRevision({ bailleur: v.bailleur.nom, logement: v.logement })
    : courrielDecompte({ bailleur: x!.bailleur.nom, logement: x!.logement });

  // Le droit d'envoyer se vérifie avant de faire partir quoi que ce soit : la trace est refusée à qui ne gère pas ce compte.
  const { data: peut } = await d.supabase.rpc("peut_gerer_bail", { p_bail: bail });
  if (!peut) return { erreur: "Votre rôle ne permet pas cette action." };

  const envoi = await envoyerCourriel({ ...message, a, bailleur: d.bailleur.nom, repondreA: d.c.marque?.email_contact || d.c.email, piece: { nom: d.nomFichier, contenu: d.pdf } });
  if (envoi.nonConfigure) return { erreur: "L'envoi d'e-mails n'est pas encore activé sur ce site. Téléchargez le document et envoyez-le depuis votre messagerie." };
  const { error } = await d.supabase.rpc("tracer_envoi", { p_bail: bail, p_nature: nature, p_reference: reference, p_destinataire: a, p_objet: message.objet, p_reussi: envoi.reussi });
  if (error) console.error("tracer_envoi", error.code);
  revalidatePath(`/locations/${bail}`);
  if (!envoi.reussi) return { erreur: "L'e-mail n'est pas parti. Réessayez dans quelques minutes ; si le problème continue, téléchargez le document." };
  if (error) return { erreur: lireErreur(error).message };
  return { info: `E-mail envoyé à ${a}.` };
}
