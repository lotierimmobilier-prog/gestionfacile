"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { chiffrer } from "./chiffrement";
import { lireErreur } from "./erreurs";
import { ibanValide, normaliserIban } from "./iban";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

/** Le compte sur lequel les locataires virent le loyer : il figure sur l'avis d'échéance et dans leur espace. */
export async function enregistrerCoordonneesPaiement(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  if (!texte(f, "titulaire")) return { erreur: "Indiquez le titulaire du compte." };
  if (!texte(f, "banque")) return { erreur: "Indiquez le nom de la banque : vos locataires le retrouvent avec l'IBAN." };
  if (texte(f, "banque").length > 120) return { erreur: "Le nom de la banque est trop long (120 caractères au plus)." };
  if (!ibanValide(texte(f, "iban"))) return { erreur: "Cet IBAN n'est pas valide. Vérifiez-le sur votre relevé d'identité bancaire." };
  const iban = normaliserIban(texte(f, "iban"));
  let chiffre: string;
  try { chiffre = chiffrer(iban); } catch { return { erreur: "Le chiffrement n'est pas réglé sur le serveur : l'IBAN n'a pas été enregistré. Prévenez l'administrateur du site." }; }
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_coordonnees_paiement", { p_org: organisation.id, p_titulaire: texte(f, "titulaire"), p_iban_chiffre: chiffre, p_iban_fin: iban.slice(-4) });
  if (error) return { erreur: lireErreur(error).message };
  const b = await supabase.rpc("regler_banque_paiement", { p_org: organisation.id, p_banque: texte(f, "banque") });
  if (b.error) return { erreur: lireErreur(b.error).message };
  revalidatePath("/", "layout");
  return { info: "Coordonnées enregistrées. Vos locataires les verront dans leur espace et sur leur avis d'échéance." };
}

export async function reglerEnvois(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  const jours = Number.parseInt(texte(f, "jours"), 10);
  if (!Number.isInteger(jours) || jours < 1 || jours > 15) return { erreur: "L'avis d'échéance part entre 1 et 15 jours avant la date." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("regler_envois", { p_org: organisation.id, p_avis: f.get("avis") === "on", p_jours: jours, p_quittance: f.get("quittance") === "on" });
  if (error) return { erreur: lireErreur(error).message };
  const g = await supabase.rpc("regler_envoi_groupe", { p_org: organisation.id, p_actif: f.get("groupe") === "on" });
  if (g.error) return { erreur: lireErreur(g.error).message };
  revalidatePath("/", "layout");
  return { info: f.get("groupe") === "on" ? "Réglage enregistré. Le premier envoi groupé aura lieu le 25." : "Réglage enregistré. Le premier passage aura lieu cette nuit." };
}

/** Alertes et automatismes de nuit. Rapprochement et révision automatiques sont désactivés tant qu'on ne les coche pas. */
export async function reglerAlertes(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  const supabase = await supabaseServeur();
  const a = await supabase.rpc("regler_alerte_paiement", { p_org: organisation.id, p_actif: f.get("paiement") === "on" });
  if (a.error) return { erreur: lireErreur(a.error).message };
  const b = await supabase.rpc("regler_automatisations", { p_org: organisation.id, p_retard: f.get("retard") === "on", p_rapprochement: f.get("rapprochement") === "on", p_revision: f.get("revision") === "on" });
  if (b.error) return { erreur: lireErreur(b.error).message };
  revalidatePath("/", "layout");
  return { info: "Réglages enregistrés. Ils s'appliquent dès cette nuit." };
}

/** Active la réception automatique des baux de Signabail et des états des lieux de Constatio. Réservé au titulaire du compte. */
export async function reglerLiaison(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("regler_liaison", { p_org: organisation.id, p_signabail: f.get("signabail") === "on", p_constatio: f.get("constatio") === "on", p_partage: f.get("partage") === "on" });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Réglage enregistré. Les prochains documents arriveront tout seuls dans « Documents »." };
}

/** Le bailleur tel qu'il figure sur ses quittances et ses courriers : nom, adresse. Réservé au titulaire du compte. */
export async function enregistrerBailleur(_: Retour, f: FormData): Promise<Retour> {
  const { organisation, role } = await contexte();
  if (role !== "proprietaire") return { erreur: "Seul le titulaire du compte règle ces informations." };
  const nom = texte(f, "nom"), codePostal = texte(f, "code_postal");
  if (!nom) return { erreur: "Indiquez le nom qui figurera sur vos quittances." };
  if (!texte(f, "adresse") || !codePostal || !texte(f, "ville")) return { erreur: "Indiquez votre adresse complète : une quittance doit identifier le bailleur." };
  if (!/^\d{5}$/.test(codePostal)) return { erreur: "Le code postal comporte 5 chiffres." };
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.from("organisations").update({ nom, adresse: texte(f, "adresse"), code_postal: codePostal, ville: texte(f, "ville") }).eq("id", organisation.id).select("id");
  if (error) return { erreur: lireErreur(error).message };
  if (!data?.length) return { erreur: "Votre rôle ne permet pas cette action." };
  revalidatePath("/", "layout");
  return { info: "Enregistré. Vos prochaines quittances et courriers portent ces informations." };
}

/** Demande un code de liaison à usage unique (15 minutes) pour relier SON compte à Signabail ou à Constatio. Réservé au titulaire. Le code s'affiche une seule fois. */
export async function demanderCodeLiaison(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  const source = String(f.get("source") ?? "");
  if (source !== "signabail" && source !== "constatio") return { erreur: "Service inconnu." };
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.rpc("creer_code_liaison", { p_org: organisation.id, p_source: source });
  if (error) return { erreur: lireErreur(error).message };
  return { info: `Votre code : ${data}. Il est valable 15 minutes et ne sert qu'une fois. Saisissez-le dans les paramètres de ${source === "signabail" ? "Signabail" : "Constatio"}, rubrique « Relier à Quittancio ».` };
}

/** Délie le compte : la réception de cette source est coupée, les documents déjà reçus restent. */
export async function delierLiaison(f: FormData) {
  const { organisation } = await contexte();
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("delier_liaison", { p_org: organisation.id, p_source: String(f.get("source") ?? "") });
  if (error) console.error("délier la liaison", error.code);
  revalidatePath("/", "layout");
}
