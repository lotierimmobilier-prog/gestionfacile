"use server";

import { revalidatePath } from "next/cache";
import { supabaseServeur } from "./supabase/serveur";
import { chiffrer } from "./chiffrement";
import { definitionCle } from "./integrations";
import { lireErreur } from "./erreurs";
import type { Retour } from "./actions-compte";

/** Change l'offre d'un compte. La base vérifie que l'appelant administre la plateforme. */
export async function changerOffre(_: Retour, f: FormData): Promise<Retour> {
  const statut = String(f.get("statut") ?? "");
  const essaiFin = String(f.get("essai_fin") ?? "") || null;
  if (statut === "essai" && !essaiFin) return { erreur: "Indiquez la date de fin de l'essai." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("admin_changer_offre", {
    p_org: String(f.get("organisation") ?? ""), p_plan: String(f.get("plan") ?? ""), p_statut: statut, p_essai_fin: essaiFin,
  });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/admin");
  return { info: "Offre mise à jour." };
}

/** Règle l'espace de documents d'une offre, en Mo. Vaut tout de suite pour tous les comptes de cette offre. */
export async function changerStockage(_: Retour, f: FormData): Promise<Retour> {
  const mo = Number(String(f.get("mo") ?? "").trim().replace(",", "."));
  if (!Number.isFinite(mo) || mo < 0 || mo > 5120) return { erreur: "Indiquez un nombre de Mo entre 0 et 5 120." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("admin_changer_stockage", { p_plan: String(f.get("plan") ?? ""), p_octets: Math.round(mo * 1048576) });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/admin");
  return { info: "Espace mis à jour." };
}

/** Règle le nombre de logements compris dans l'offre gratuite. Vaut pour tous les comptes gratuits, dès maintenant. */
export async function changerLotsGratuits(_: Retour, f: FormData): Promise<Retour> {
  const lots = Number(String(f.get("lots") ?? "").trim());
  if (!Number.isInteger(lots) || lots < 1 || lots > 50) return { erreur: "Indiquez un nombre entier de logements, entre 1 et 50." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("admin_changer_lots_gratuits", { p_lots: lots });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: `L'offre gratuite comprend maintenant ${lots} logement${lots > 1 ? "s" : ""}.` };
}

/**
 * Enregistre un indice publié par l'Insee (IRL ou ILC). Chaque valeur est lue sur la publication officielle : rien n'est jamais préenregistré
 * pour l'ILC. La base vérifie que l'appelant administre la plateforme.
 */
export async function enregistrerIndice(_: Retour, f: FormData): Promise<Retour> {
  const code = String(f.get("code") ?? ""), annee = Number(f.get("annee")), trimestre = Number(f.get("trimestre"));
  const valeur = Number(String(f.get("valeur") ?? "").trim().replace(",", ".")), publie = String(f.get("publie_le") ?? "");
  if (!["IRL", "ILC"].includes(code)) return { erreur: "Choisissez l'indice : IRL ou ILC." };
  if (!Number.isInteger(annee) || annee < 1990 || annee > 2100) return { erreur: "Indiquez l'année de l'indice." };
  if (![1, 2, 3, 4].includes(trimestre)) return { erreur: "Indiquez le trimestre (1 à 4)." };
  if (!Number.isFinite(valeur) || valeur <= 0 || valeur > 9999) return { erreur: "Indiquez la valeur de l'indice, par exemple 148,06." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publie)) return { erreur: "Indiquez la date de publication." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("admin_enregistrer_indice", { p_code: code, p_zone: "metropole", p_annee: annee, p_trimestre: trimestre, p_valeur: valeur, p_publie_le: publie });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/admin");
  return { info: `${code} du ${trimestre === 1 ? "1er" : `${trimestre}e`} trimestre ${annee} enregistré : ${valeur.toFixed(2).replace(".", ",")}.` };
}

/**
 * Enregistre la clé d'un service externe. La valeur est chiffrée ICI, par le serveur, avant d'aller en base ; elle n'est jamais renvoyée.
 * La base vérifie que l'appelant administre la plateforme.
 */
export async function enregistrerCle(_: Retour, f: FormData): Promise<Retour> {
  const cle = String(f.get("cle") ?? ""), valeur = String(f.get("valeur") ?? "").trim();
  const def = definitionCle(cle);
  if (!def) return { erreur: "Clé inconnue." };
  if (valeur.length < 8 || /\s/.test(valeur)) return { erreur: "Collez la clé entière, sans espace." };
  if (def.debut && !valeur.startsWith(def.debut)) return { erreur: `Cette clé commence par « ${def.debut} ». Vérifiez que vous avez copié la bonne.` };
  let chiffree: string;
  try { chiffree = chiffrer(valeur); } catch { return { erreur: "Le chiffrement n'est pas réglé sur le serveur (CLE_CHIFFREMENT). La clé n'a pas été enregistrée." }; }
  const { error } = await (await supabaseServeur()).rpc("admin_enregistrer_secret", { p_cle: cle, p_valeur_chiffree: chiffree, p_fin: valeur.slice(-4) });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/admin");
  return { info: `Clé enregistrée (se termine par ${valeur.slice(-4)}).` };
}

export async function effacerCle(f: FormData) {
  const { error } = await (await supabaseServeur()).rpc("admin_effacer_secret", { p_cle: String(f.get("cle") ?? "") });
  if (error) console.error("admin_effacer_secret", error.code);
  revalidatePath("/admin");
}

/** Supplément mensuel (TTC) d'une option de l'offre Pro, réglé par l'administrateur ; 0 = incluse ; décochée = plus proposée. Les prix ne sont jamais dans le code. */
export async function reglerOptionPro(_: Retour, f: FormData): Promise<Retour> {
  const brut = String(f.get("supplement") ?? "").trim().replace(",", ".").replace(/\s/g, "");
  const euros = brut === "" ? 0 : Number(brut);
  if (!Number.isFinite(euros) || euros < 0 || euros > 1000) return { erreur: "Indiquez un supplément entre 0 et 1 000 € par mois. Exemple : 9,90" };
  const { error } = await (await supabaseServeur()).rpc("admin_regler_option_pro", { p_code: String(f.get("code") ?? ""), p_supplement_cents: Math.round(euros * 100), p_actif: f.get("actif") === "on" });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/admin"); revalidatePath("/pour-les-pros");
  return { info: euros > 0 ? `Supplément enregistré : ${euros.toFixed(2).replace(".", ",")} € par mois.` : "Option incluse dans l'offre." };
}
