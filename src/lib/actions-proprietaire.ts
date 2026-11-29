"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { Retour } from "./actions-compte";
import { courrielEspaceProprietaire } from "./courriel";
import { envoyerCourriel } from "./courriel-envoi";
import { lireErreur } from "./erreurs";
import { URL_SITE } from "./produit";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

/** Crée le lien de l'espace du propriétaire. Il n'est montré qu'ici, une fois : seule son empreinte est gardée. Envoyé par e-mail si la case est cochée. */
export async function creerAccesProprietaire(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const proprietaire = texte(f, "proprietaire");
  const { data: jeton, error } = await supabase.rpc("creer_acces_proprietaire", { p_proprietaire: proprietaire });
  if (error) return { erreur: lireErreur(error).message };
  const lien = `${(await headers()).get("origin") ?? URL_SITE}/proprietaire/${jeton}`;
  revalidatePath("/mandats");
  if (f.get("envoyer") !== "on") return { info: `Lien à transmettre au propriétaire (il ne sera plus affiché) : ${lien}` };
  const { data: p } = await supabase.from("proprietaires").select("email").eq("id", proprietaire).maybeSingle();
  const a = (p?.email as string | null)?.trim().toLowerCase();
  if (!a) return { info: `Aucune adresse e-mail n'est enregistrée pour ce propriétaire. Lien à lui transmettre (il ne sera plus affiché) : ${lien}` };
  const c = await contexte();
  const agence = c.marque?.raison_sociale || c.organisation.nom;
  const message = courrielEspaceProprietaire({ agence, lien });
  const envoi = await envoyerCourriel({ ...message, a, bailleur: agence, repondreA: c.marque?.email_contact || c.email });
  return envoi.reussi
    ? { info: `Lien envoyé à ${a}. Le voici, au cas où (il ne sera plus affiché) : ${lien}` }
    : { info: `Le lien n'a pas pu être envoyé par e-mail${envoi.nonConfigure ? " (l'envoi d'e-mails n'est pas encore activé)" : ""}. À transmettre au propriétaire (il ne sera plus affiché) : ${lien}` };
}

export async function revoquerAccesProprietaire(f: FormData) {
  const { error } = await (await supabaseServeur()).rpc("revoquer_acces_proprietaire", { p_proprietaire: texte(f, "proprietaire") });
  if (error) console.error("revoquer_acces_proprietaire", error.code);
  revalidatePath("/mandats");
}
