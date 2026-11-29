"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { lireErreur } from "./erreurs";
import { contexte } from "./session";
import { versCentimes } from "./saisie";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

/** Enregistre (ou remplace) le crédit d'un logement. Un seul crédit par logement. */
export async function enregistrerCredit(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  const capital = versCentimes(texte(f, "capital"));
  if (capital === null || capital <= 0) return { erreur: "Indiquez le capital emprunté. Exemple : 120000 ou 120 000,00." };
  const taux = Number(texte(f, "taux").replace(",", ".").replace("%", ""));
  if (!Number.isFinite(taux) || taux < 0 || taux > 30) return { erreur: "Le taux annuel se situe entre 0 et 30 %. Exemple : 3,5." };
  const annees = Number.parseInt(texte(f, "annees") || "0", 10), moisEnPlus = Number.parseInt(texte(f, "mois") || "0", 10);
  const duree = annees * 12 + moisEnPlus;
  if (!(annees >= 0 && moisEnPlus >= 0 && moisEnPlus <= 11) || duree < 1 || duree > 480) return { erreur: "La durée va de 1 mois à 40 ans. Exemple : 20 ans et 0 mois." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte(f, "date_debut"))) return { erreur: "Indiquez la date de la première mensualité." };
  const assurance = texte(f, "assurance") ? versCentimes(texte(f, "assurance")) : 0;
  if (assurance === null || assurance < 0) return { erreur: "L'assurance mensuelle n'est pas lisible. Exemple : 25 ou 25,50 (0 si elle est comprise)." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.from("credits_immobiliers").upsert({
    organisation_id: c.organisation.id, lot_id: texte(f, "lot"), banque: texte(f, "banque") || null, capital_cents: capital, taux_bp: Math.round(taux * 100),
    duree_mois: duree, date_debut: texte(f, "date_debut"), assurance_mensuelle_cents: assurance,
  }, { onConflict: "lot_id" });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Crédit enregistré : le tableau d'amortissement et le cash-flow sont à jour." };
}

export async function supprimerCredit(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.from("credits_immobiliers").delete().eq("lot_id", texte(f, "lot"));
  revalidatePath("/", "layout");
}
