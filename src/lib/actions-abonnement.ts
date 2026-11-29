"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Retour } from "./actions-compte";
import { lireSecret } from "./integrations";
import { URL_SITE } from "./produit";
import { appelStripe, corpsSessionPaiement } from "./stripe";
import { prixPourLogements, type Palier } from "./tarifs";
import { estProprietaire } from "./droits";
import { lireErreur } from "./erreurs";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

type Client = Awaited<ReturnType<typeof supabaseServeur>>;
async function abonnementStripe(supabase: Client, org: string): Promise<string | null> {
  const { data } = await supabase.rpc("stripe_du_compte", { p_org: org });
  return ((data ?? []) as { abonnement: string | null }[])[0]?.abonnement ?? null;
}

/**
 * Résilie l'abonnement. Payé avec Stripe : il s'arrête à la fin de la période déjà payée (Stripe prévient ensuite Quittancio, et le compte repasse alors à l'offre
 * gratuite). Activé à la main : retour immédiat à l'offre gratuite. Dans les deux cas, les données sont conservées. Seul le titulaire le peut, après confirmation.
 */
export async function resilierAbonnement(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  if (!estProprietaire(c.role)) return { erreur: "Seul le titulaire du compte peut résilier l'abonnement." };
  if (f.get("confirmer") !== "on") return { erreur: "Cochez la case pour confirmer la résiliation." };
  const supabase = await supabaseServeur();
  const abonnement = await abonnementStripe(supabase, c.organisation.id);
  if (abonnement) {
    const cle = await lireSecret("STRIPE_CLE_SECRETE");
    if (!cle) return { erreur: "Le paiement en ligne n'est pas joignable pour l'instant. Réessayez dans un instant." };
    const r = await appelStripe({ chemin: `/subscriptions/${encodeURIComponent(abonnement)}`, corps: { cancel_at_period_end: true }, cle });
    if (!r.ok) return { erreur: `La résiliation n'a pas pu être enregistrée chez Stripe : ${r.message}` };
    revalidatePath("/", "layout");
    return { info: "Résiliation enregistrée : votre offre reste active jusqu'à la fin de la période déjà payée, puis votre compte repassera à l'offre gratuite. Vos données sont conservées. Aucun nouveau prélèvement n'aura lieu." };
  }
  const { error } = await supabase.rpc("resilier_abonnement", { p_org: c.organisation.id });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Votre abonnement est résilié : votre compte est revenu à l'offre gratuite. Vos données sont conservées." };
}

/** Prix mensuel TTC, en centimes, d'une offre pour un nombre de logements : toujours calculé ici, avec les paliers de la base. */
async function prixDuServeur(supabase: Client, plan: string, lots: number) {
  const [{ data: p }, { data: g }, { data: pal }] = await Promise.all([
    supabase.from("plans").select("code, nom, edition, ordre").eq("code", plan).maybeSingle(),
    supabase.from("plans").select("lots_max").eq("code", "gratuit").maybeSingle(),
    supabase.from("paliers_tarifs").select("lots_max, prix_mensuel_cents").eq("plan_code", plan).order("ordre"),
  ]);
  if (!p) return null;
  const prix = prixPourLogements((pal ?? []) as Palier[], lots, plan === "pro" ? 0 : ((g?.lots_max as number | null) ?? 2));
  return { nom: p.nom as string, edition: p.edition as string, ordre: p.ordre as number, prixCents: prix };
}

/** Ouvre le paiement sécurisé Stripe pour l'offre et le nombre de logements choisis. L'offre est activée au retour, par le message signé de Stripe. */
export async function payerOffre(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  if (!estProprietaire(c.role)) return { erreur: "Seul le titulaire du compte peut choisir l'offre." };
  const lots = Number.parseInt(String(f.get("lots") ?? ""), 10), plan = String(f.get("plan") ?? "");
  if (!Number.isInteger(lots) || lots < 1 || lots > 100000) return { erreur: "Indiquez le nombre de logements souhaité." };
  const cle = await lireSecret("STRIPE_CLE_SECRETE");
  if (!cle) return { erreur: "Le paiement en ligne n'est pas encore ouvert." };
  const supabase = await supabaseServeur();
  if (await abonnementStripe(supabase, c.organisation.id)) return { erreur: "Vous avez déjà un abonnement : utilisez « Changer mon nombre de logements »." };
  const offre = await prixDuServeur(supabase, plan, lots);
  if (!offre || plan === "gratuit" || offre.edition !== c.plan.edition || offre.ordre < c.plan.ordre) return { erreur: "Cette offre n'est pas proposée pour ce compte." };
  if (!offre.prixCents || offre.prixCents <= 0) return { erreur: "Aucun tarif n'est défini pour ce nombre de logements. Contactez-nous." };
  const r = await appelStripe<{ url?: string }>({ chemin: "/checkout/sessions", cle, corps: corpsSessionPaiement({
    organisationId: c.organisation.id, plan, nomPlan: offre.nom, lots, prixCents: offre.prixCents, email: c.email,
    urlSucces: `${URL_SITE}/abonnement?paiement=ok`, urlAnnulation: `${URL_SITE}/abonnement?paiement=annule` }) });
  if (!r.ok || !r.data.url) return { erreur: `Le paiement n'a pas pu être ouvert : ${r.ok ? "adresse manquante" : r.message}` };
  redirect(r.data.url);
}

/** Change le nombre de logements d'un abonnement payé : le prix de l'abonnement est modifié chez Stripe, avec ajustement au prorata. */
export async function modifierFormule(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  if (!estProprietaire(c.role)) return { erreur: "Seul le titulaire du compte peut changer l'offre." };
  const lots = Number.parseInt(String(f.get("lots") ?? ""), 10);
  if (!Number.isInteger(lots) || lots < 1 || lots > 100000) return { erreur: "Indiquez le nombre de logements souhaité." };
  const cle = await lireSecret("STRIPE_CLE_SECRETE");
  if (!cle) return { erreur: "Le paiement en ligne n'est pas joignable pour l'instant. Réessayez dans un instant." };
  const supabase = await supabaseServeur();
  const abonnement = await abonnementStripe(supabase, c.organisation.id);
  if (!abonnement) return { erreur: "Aucun abonnement payé en ligne sur ce compte." };
  const offre = await prixDuServeur(supabase, c.plan.code, lots);
  if (!offre?.prixCents || offre.prixCents <= 0) return { erreur: "Aucun tarif n'est défini pour ce nombre de logements. Contactez-nous." };
  const lu = await appelStripe<{ items?: { data?: { id: string; price?: { product?: string } }[] } }>({ methode: "GET", chemin: `/subscriptions/${encodeURIComponent(abonnement)}`, cle });
  const item = lu.ok ? lu.data.items?.data?.[0] : null;
  if (!lu.ok || !item?.price?.product) return { erreur: `L'abonnement n'a pas pu être lu chez Stripe : ${lu.ok ? "réponse incomplète" : lu.message}` };
  const r = await appelStripe({ chemin: `/subscriptions/${encodeURIComponent(abonnement)}`, cle, corps: {
    proration_behavior: "create_prorations", cancel_at_period_end: false, metadata: { lots: String(lots) },
    items: [{ id: item.id, price_data: { currency: "eur", product: item.price.product, unit_amount: offre.prixCents, recurring: { interval: "month" } } }] } });
  if (!r.ok) return { erreur: `Le changement n'a pas pu être enregistré chez Stripe : ${r.message}` };
  await supabase.rpc("noter_lots_abonnement", { p_org: c.organisation.id, p_lots: lots });
  revalidatePath("/", "layout");
  return { info: `Votre formule passe à ${lots} logement${lots > 1 ? "s" : ""}, ${(offre.prixCents / 100).toFixed(2).replace(".", ",")} € TTC par mois. L'écart de la période en cours est ajusté au prorata sur votre prochaine facture.` };
}

/** Enregistre l'offre voulue et le nombre de logements souhaités (le prix se calcule avec les paliers). L'administration active ensuite l'offre. */
export async function demanderOffre(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  if (!estProprietaire(c.role)) return { erreur: "Seul le titulaire du compte peut choisir l'offre." };
  const lots = Number.parseInt(String(f.get("lots") ?? ""), 10), plan = String(f.get("plan") ?? "");
  if (!Number.isInteger(lots) || lots < 1) return { erreur: "Indiquez le nombre de logements souhaité." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("demander_offre", { p_org: c.organisation.id, p_plan: plan, p_lots: lots });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: `Votre demande est enregistrée : offre ${plan === "pro" ? "Pro Agence" : "Plus"}, ${lots} logement${lots > 1 ? "s" : ""}. Nous l'activons sur votre compte et vous prévenons.` };
}

export async function annulerDemandeOffre(f: FormData) {
  void f;
  const c = await contexte();
  if (!estProprietaire(c.role)) return;
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_demande_offre", { p_org: c.organisation.id });
  revalidatePath("/", "layout");
}

/** Réservé à l'administration de la plateforme : met le compte ouvert sur la formule choisie, tout de suite, pour la tester. Les données ne sont jamais touchées. */
export async function testerFormule(f: FormData) {
  const c = await contexte();
  const plan = String(f.get("plan") ?? "");
  if (!["gratuit", "plus", "pro"].includes(plan)) return;
  const supabase = await supabaseServeur();
  const { data: admin } = await supabase.rpc("est_admin_plateforme");
  if (!admin) return;
  const { error } = await supabase.rpc("admin_changer_offre", { p_org: c.organisation.id, p_plan: plan, p_statut: "actif", p_essai_fin: null });
  if (error) console.error("tester formule", error.code);
  revalidatePath("/", "layout");
}
