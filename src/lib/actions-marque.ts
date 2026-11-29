"use server";

import { revalidatePath } from "next/cache";
import { supabaseServeur } from "./supabase/serveur";
import { contexte } from "./session";
import { lireErreur } from "./erreurs";
import { LOGO_OCTETS_MAX, LOGO_TYPES, couleurAcceptable } from "./marque";
import type { Retour } from "./actions-compte";

const CHAMPS = ["raison_sociale", "forme_juridique", "capital_social", "rcs", "tva_intracom", "adresse", "code_postal", "ville",
  "telephone", "email_contact", "carte_pro_numero", "carte_pro_delivree_par", "garant_nom", "garant_adresse",
  "assureur_rcp", "assureur_rcp_adresse", "mediateur", "mediateur_adresse", "mentions_libres"] as const;

// Une mention légale donne le nom ET l'adresse : chaque nom saisi exige son adresse.
const COUPLES = [
  { genre: "mediateur", nom: "mediateur", adresse: "mediateur_adresse", libelle: "du médiateur de la consommation" },
  { genre: "garant", nom: "garant_nom", adresse: "garant_adresse", libelle: "du garant financier" },
  { genre: "assureur", nom: "assureur_rcp", adresse: "assureur_rcp_adresse", libelle: "de l'assureur de responsabilité civile professionnelle" },
] as const;

export async function enregistrerMarque(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  const texte = (cle: string) => String(f.get(cle) ?? "").trim() || null;
  const ligne: Record<string, string | null> = { organisation_id: organisation.id };
  for (const cle of CHAMPS) ligne[cle] = texte(cle);

  if (f.get("couleur_origine") === "on") {
    ligne.couleur = null;
  } else {
    const couleur = String(f.get("couleur") ?? "").toLowerCase();
    if (!couleurAcceptable(couleur)) {
      return { erreur: "Cette couleur est trop claire : le texte blanc des boutons ne se lirait pas dessus. Choisissez une teinte plus soutenue." };
    }
    ligne.couleur = couleur;
  }

  const siret = (texte("siret") ?? "").replace(/\s/g, "");
  if (siret && !/^\d{14}$/.test(siret)) return { erreur: "Le SIRET comporte 14 chiffres." };
  ligne.siret = siret || null;
  for (const c of COUPLES) if (ligne[c.nom] && !ligne[c.adresse]) return { erreur: `Indiquez l'adresse ${c.libelle} : la mention légale doit donner son nom et son adresse.` };
  if ((ligne.mentions_libres ?? "").length > 2000) return { erreur: "Les mentions complémentaires sont limitées à 2 000 caractères." };

  const fichier = f.get("logo");
  if (f.get("logo_retirer") === "on") {
    ligne.logo_type = null; ligne.logo_base64 = null;
  } else if (fichier instanceof File && fichier.size > 0) {
    if (!LOGO_TYPES.includes(fichier.type)) return { erreur: "Le logo doit être une image PNG, JPEG ou WebP." };
    if (fichier.size > LOGO_OCTETS_MAX) return { erreur: "Le logo dépasse 200 Ko. Réduisez l'image puis réessayez." };
    ligne.logo_type = fichier.type;
    ligne.logo_base64 = Buffer.from(await fichier.arrayBuffer()).toString("base64");
  }
  // Sans nouveau fichier, les colonnes du logo restent absentes de la ligne : le logo en place est conservé.

  const supabase = await supabaseServeur();
  const { error } = await supabase.from("organisation_marque").upsert(ligne, { onConflict: "organisation_id" });
  if (error) return { erreur: lireErreur(error).message };
  // Mémoire des saisies : ces noms et adresses se proposent la prochaine fois, d'un compte à l'autre, pour cette personne seulement.
  const retenues = COUPLES.filter((c) => ligne[c.nom] && ligne[c.adresse]).map((c) => ({ genre: c.genre, nom: ligne[c.nom]!, adresse: ligne[c.adresse]!, updated_at: new Date().toISOString() }));
  if (retenues.length) {
    const { error: e2 } = await supabase.from("suggestions_saisie").upsert(retenues, { onConflict: "user_id,genre,nom" });
    if (e2) console.error("suggestions_saisie", e2.code);
  }
  revalidatePath("/", "layout");
  return { info: "Personnalisation enregistrée." };
}

/** Couleur et logo seuls : offres Plus et Pro. Ne touche à aucune information légale (réservées à la Pro, la base le vérifie). */
export async function enregistrerIdentite(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  const ligne: Record<string, string | null> = { organisation_id: organisation.id };
  if (f.get("couleur_origine") === "on") ligne.couleur = null;
  else {
    const couleur = String(f.get("couleur") ?? "").toLowerCase();
    if (!couleurAcceptable(couleur)) return { erreur: "Cette couleur est trop claire : le texte blanc des boutons ne se lirait pas dessus. Choisissez une teinte plus soutenue." };
    ligne.couleur = couleur;
  }
  const fichier = f.get("logo");
  if (f.get("logo_retirer") === "on") { ligne.logo_type = null; ligne.logo_base64 = null; }
  else if (fichier instanceof File && fichier.size > 0) {
    if (!LOGO_TYPES.includes(fichier.type)) return { erreur: "Le logo doit être une image PNG, JPEG ou WebP." };
    if (fichier.size > LOGO_OCTETS_MAX) return { erreur: "Le logo dépasse 200 Ko. Réduisez l'image puis réessayez." };
    ligne.logo_type = fichier.type;
    ligne.logo_base64 = Buffer.from(await fichier.arrayBuffer()).toString("base64");
  }
  const supabase = await supabaseServeur();
  const { error } = await supabase.from("organisation_marque").upsert(ligne, { onConflict: "organisation_id" });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Logo et couleur enregistrés." };
}
