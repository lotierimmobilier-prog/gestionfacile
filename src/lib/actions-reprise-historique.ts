"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { aujourdhuiParis } from "./dates";
import { peutGerer } from "./droits";
import { lireErreur } from "./erreurs";
import { lireMoisReprise, lireSoldeReprise, type RecapReprise } from "./reprise-historique";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();
const identifiant = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

export type RetourRecap = { erreur?: string; recap?: RecapReprise; soldeCents?: number; mois?: string };

/** Étape 1 : ce qui sera marqué comme réglé avant la gestion. Rien n'est modifié. */
export async function apercuReprise(_: RetourRecap | undefined, f: FormData): Promise<RetourRecap> {
  const c = await contexte();
  if (!peutGerer(c.role)) return { erreur: "Votre rôle ne permet pas de déclarer des loyers comme réglés avant la gestion." };
  const bail = texte(f, "bail");
  if (!identifiant(bail)) return { erreur: "Location introuvable." };
  const mois = lireMoisReprise(texte(f, "mois"), aujourdhuiParis());
  if (!mois) return { erreur: "Choisissez le mois jusqu'auquel le locataire est à jour (pas un mois à venir)." };
  const solde = lireSoldeReprise(texte(f, "solde"));
  if ("erreur" in solde) return { erreur: solde.erreur };
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.rpc("apercu_reprise", { p_bail: bail, p_jusqu_au: mois });
  if (error) return { erreur: lireErreur(error).message };
  const r = data as { jusqu_au: string; nb_echeances: number; total_cents: number; dont_encaisse_cents: number; premier: string | null; dernier: string | null; reprise_active: boolean; mois_valable: boolean };
  if (r.reprise_active) return { erreur: "Une reprise d'historique est déjà en place sur cette location : annulez-la avant d'en déclarer une autre." };
  if (!r.mois_valable) return { erreur: "Ce mois précède l'entrée du locataire : il n'y a rien à reprendre." };
  return { mois, soldeCents: solde.cents, recap: { jusquAu: r.jusqu_au, nbEcheances: r.nb_echeances, totalCents: r.total_cents, dontEncaisseCents: r.dont_encaisse_cents,
    premier: r.premier, dernier: r.dernier, repriseActive: r.reprise_active, moisValable: r.mois_valable } };
}

/** Étape 2, après confirmation : déclare les loyers antérieurs comme réglés avant la gestion. Réversible. */
export async function declarerLoyersRepris(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  if (!peutGerer(c.role)) return { erreur: "Votre rôle ne permet pas de déclarer des loyers comme réglés avant la gestion." };
  if (f.get("confirmer") !== "on") return { erreur: "Cochez la case de confirmation après avoir lu le récapitulatif." };
  const bail = texte(f, "bail");
  const mois = lireMoisReprise(texte(f, "mois"), aujourdhuiParis());
  const solde = lireSoldeReprise(texte(f, "solde"));
  if (!identifiant(bail) || !mois) return { erreur: "Choisissez le mois jusqu'auquel le locataire est à jour." };
  if ("erreur" in solde) return { erreur: solde.erreur };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("declarer_loyers_repris", { p_bail: bail, p_jusqu_au: mois, p_solde_cents: solde.cents });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Les loyers antérieurs sont déclarés réglés avant la gestion. Vous pouvez annuler cette déclaration à tout moment." };
}

/** Annule une reprise d'historique : les loyers reviennent, le solde de reprise est retiré. */
export async function annulerRepriseHistorique(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  if (!peutGerer(c.role)) return { erreur: "Votre rôle ne permet pas d'annuler cette déclaration." };
  const reprise = texte(f, "reprise");
  if (!identifiant(reprise)) return { erreur: "Reprise introuvable." };
  if (f.get("confirmer") !== "on") return { erreur: "Cochez la case de confirmation pour annuler." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("annuler_reprise", { p_reprise: reprise, p_motif: texte(f, "motif") || null });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "La déclaration est annulée : les loyers antérieurs sont revenus dans les échéances." };
}
