"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { createHash } from "node:crypto";
import { adresseValable, courrielDecompte, courrielQuittance, courrielRegularisation, courrielRelance, courrielRevision } from "./courriel";
import { envoyerCourriel } from "./courriel-envoi";
import { pdfDecompte, pdfQuittance, pdfRegularisation, pdfRelance, pdfRevision } from "./documents";
import { lireErreur } from "./erreurs";

/** Envoie une quittance, un reçu ou une lettre de relance au locataire, et garde la trace de l'envoi. */
export async function envoyerDocument(_: Retour, f: FormData): Promise<Retour> {
  const bail = String(f.get("bail") ?? ""), a = String(f.get("destinataire") ?? "").trim().toLowerCase();
  const [nature, reference] = String(f.get("document") ?? "").split(":");
  if (!reference || !["quittance", "relance", "revision", "decompte", "regularisation"].includes(nature)) return { erreur: "Choisissez le document à envoyer." };
  if (!adresseValable(a)) return { erreur: "Indiquez l'adresse e-mail du locataire. Exemple : camille.durand@exemple.fr" };

  const q = nature === "quittance" ? await pdfQuittance(bail, reference) : null;
  const r = nature === "relance" ? await pdfRelance(bail, reference) : null;
  const v = nature === "revision" ? await pdfRevision(bail, reference) : null;
  const x = nature === "decompte" ? await pdfDecompte(bail, reference) : null;
  const g = nature === "regularisation" ? await pdfRegularisation(bail, reference) : null;
  const d = q ?? r ?? v ?? x ?? g;
  if (!d) return { erreur: "Ce document est introuvable." };
  const message = q
    ? courrielQuittance({ bailleur: q.bailleur.nom, logement: q.logement, periodeDebut: q.echeance.periode_debut, periodeFin: q.echeance.periode_fin, quittance: q.echeance.statut === "paye" })
    : r ? courrielRelance({ bailleur: r.bailleur.nom, logement: r.logement, titre: r.titre, resteCents: r.relance.reste_cents })
    : v ? courrielRevision({ bailleur: v.bailleur.nom, logement: v.logement })
    : g ? courrielRegularisation({ bailleur: g.bailleur.nom, logement: g.logement })
    : courrielDecompte({ bailleur: x!.bailleur.nom, logement: x!.logement });

  // Le droit d'envoyer se vérifie avant de faire partir quoi que ce soit : la trace est refusée à qui ne gère pas ce compte.
  const { data: peut } = await d.supabase.rpc("peut_gerer_bail", { p_bail: bail });
  if (!peut) return { erreur: "Votre rôle ne permet pas cette action." };

  // La régularisation des charges est aussi déposée dans l'espace du locataire, avant l'e-mail : le dépôt ne dépend jamais de l'envoi.
  // Un deuxième envoi du même décompte retrouve le document déjà déposé au lieu d'en créer un second.
  let depose: string | null = null;
  if (g) {
    const { data: deja } = await d.supabase.from("documents").select("id").eq("bail_id", bail).eq("nom", g.nomFichier).eq("visible_locataire", true).limit(1).maybeSingle();
    if (deja) depose = String(deja.id);
    else {
      const { data: id, error: erreurDepot } = await d.supabase.rpc("ajouter_document", {
        p_org: g.location.organisation_id, p_nom: g.nomFichier, p_categorie: "courrier", p_bail: bail, p_lot: null,
        p_base64: Buffer.from(g.pdf).toString("base64"), p_empreinte: createHash("sha256").update(g.pdf).digest("hex"), p_partage: true,
      });
      if (erreurDepot) return { erreur: lireErreur(erreurDepot).message };
      depose = String(id);
    }
    revalidatePath(`/locations/${bail}`);
  }

  const envoi = await envoyerCourriel({ ...message, a, bailleur: d.bailleur.nom, repondreA: d.c.marque?.email_contact || d.c.email, piece: { nom: d.nomFichier, contenu: d.pdf } });
  if (envoi.nonConfigure) return { erreur: `${depose ? "Le décompte est déposé dans l'espace du locataire. " : ""}L'envoi d'e-mails n'est pas encore activé sur ce site. Téléchargez le document et envoyez-le depuis votre messagerie.` };
  // Pour la régularisation, la trace porte sur le document déposé : le passage de nuit qui annonce les nouveaux documents ne reprévient donc pas le locataire.
  const { error } = await d.supabase.rpc("tracer_envoi", { p_bail: bail, p_nature: depose ? "document" : nature, p_reference: depose ?? reference, p_destinataire: a, p_objet: message.objet, p_reussi: envoi.reussi });
  if (error) console.error("tracer_envoi", error.code);
  revalidatePath(`/locations/${bail}`);
  if (!envoi.reussi) return { erreur: "L'e-mail n'est pas parti. Réessayez dans quelques minutes ; si le problème continue, téléchargez le document." };
  if (error) return { erreur: lireErreur(error).message };
  return { info: `E-mail envoyé à ${a}.${depose ? " Le décompte est aussi déposé dans l'espace du locataire." : ""}` };
}
