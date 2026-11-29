"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { adresseValable, courrielMessageLocataire } from "./courriel";
import { envoyerCourriel } from "./courriel-envoi";
import { lireErreur } from "./erreurs";
import { lireLocation } from "./locations";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

/**
 * Écrit au(x) locataire(s) d'une location, depuis la fiche, au nom du bailleur ; les réponses vont à son adresse. Un message part séparément à
 * chaque destinataire choisi (jamais une liste visible de tous). Chaque envoi laisse une trace ; la base limite à 20 par location et par jour.
 */
export async function envoyerMessageLocataire(_: Retour, f: FormData): Promise<Retour> {
  const bail = String(f.get("bail") ?? ""), objet = String(f.get("objet") ?? "").trim(), corps = String(f.get("corps") ?? "").trim();
  if (objet.length < 3) return { erreur: "Donnez un objet à votre message (3 caractères au moins)." };
  if (objet.length > 150) return { erreur: "L'objet est limité à 150 caractères." };
  if (!corps) return { erreur: "Écrivez votre message." };
  if (corps.length > 5000) return { erreur: "Le message est limité à 5 000 caractères." };

  const location = await lireLocation(bail);
  if (!location) return { erreur: "Cette location est introuvable." };
  // Les destinataires possibles sont uniquement les adresses des locataires de cette location ; la base le revérifie.
  const possibles = location.locataires.map((l) => l.email?.trim().toLowerCase()).filter((e): e is string => !!e && adresseValable(e));
  const choisis = f.getAll("destinataire").map((x) => String(x).trim().toLowerCase());
  const a = choisis.length ? possibles.filter((e) => choisis.includes(e)) : possibles;
  if (a.length === 0) return { erreur: "Aucun locataire de cette location n'a d'adresse e-mail enregistrée. Ajoutez-la sur la fiche du locataire." };

  const supabase = await supabaseServeur();
  const { data: restants, error: errLimite } = await supabase.rpc("messages_restants", { p_bail: bail });
  if (errLimite) return { erreur: lireErreur(errLimite).message };
  if (Number(restants) < a.length) return { erreur: "Vous avez atteint la limite de 20 messages par jour pour cette location. Réessayez demain." };

  const c = await contexte();
  const bailleur = c.marque?.raison_sociale || c.organisation.nom;
  const message = courrielMessageLocataire({ bailleur, objet, corps });
  let partis = 0, echecs = 0;
  for (const dest of a) {
    const envoi = await envoyerCourriel({ ...message, a: dest, bailleur, repondreA: c.marque?.email_contact || c.email });
    if (envoi.nonConfigure) return { erreur: "L'envoi d'e-mails n'est pas encore activé sur ce site. Écrivez au locataire depuis votre messagerie." };
    const { error } = await supabase.rpc("tracer_message_locataire", { p_bail: bail, p_destinataire: dest, p_objet: message.objet, p_corps: corps, p_reussi: envoi.reussi });
    if (error) console.error("tracer_message_locataire", error.code);
    if (envoi.reussi) partis++; else echecs++;
  }
  revalidatePath(`/locations/${bail}`);
  if (partis === 0) return { erreur: "Le message n'est pas parti. Réessayez dans quelques minutes." };
  return { info: `${partis === 1 ? "Message envoyé" : `${partis} messages envoyés`}${echecs ? `, ${echecs} n'a pas pu partir` : ""}. Sa réponse arrivera dans votre messagerie, à ${c.marque?.email_contact || c.email}.` };
}
