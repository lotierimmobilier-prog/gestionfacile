import { lireSecret } from "@/lib/integrations";
import { verifierSignatureStripe } from "@/lib/stripe";
import { clientService } from "@/lib/supabase/service";

// Réception des messages de Stripe (webhook). Adresse à déclarer chez Stripe : /api/stripe/webhook. Événements suivis :
//   checkout.session.completed      → l'offre payée est activée sur le compte ;
//   customer.subscription.deleted   → l'abonnement est terminé : le compte repasse à l'offre gratuite (données conservées) ;
//   customer.subscription.updated   → idem si Stripe le passe en « canceled », « unpaid » ou « incomplete_expired » ;
//   invoice.payment_failed          → journalisé seulement : Stripe relance, puis résilie lui-même (événement précédent).
// Réponses : 200 (traité ou ignoré), 400 format, 401 signature, 413 trop gros, 500 à réessayer (Stripe renvoie), 503 non réglé.
const json = (statut: number, corps: unknown) => Response.json(corps, { status: statut, headers: { "cache-control": "no-store" } });
const MAX = 1_000_000;

type Evenement = { id?: string; type?: string; data?: { object?: Record<string, unknown> } };
const texte = (v: unknown) => (typeof v === "string" ? v : "");

export async function POST(requete: Request) {
  const secret = await lireSecret("STRIPE_WEBHOOK_SECRET");
  if (!secret) return json(503, { statut: "erreur", motif: "webhook_non_regle" });
  if (Number(requete.headers.get("content-length") ?? 0) > MAX) return json(413, { statut: "refuse" });
  const brut = await requete.text();
  if (brut.length > MAX) return json(413, { statut: "refuse" });
  if (!verifierSignatureStripe(secret, requete.headers.get("stripe-signature"), brut)) return json(401, { statut: "refuse", motif: "signature" });
  let e: Evenement;
  try { e = JSON.parse(brut) as Evenement; } catch { return json(400, { statut: "refuse", motif: "format" }); }
  const id = texte(e.id), type = texte(e.type), objet = e.data?.object ?? {};
  if (!id || !type) return json(400, { statut: "refuse", motif: "format" });

  const service = clientService();
  try {
    if (type === "checkout.session.completed" && objet.mode === "subscription") {
      const meta = (objet.metadata ?? {}) as Record<string, unknown>;
      const org = texte(objet.client_reference_id) || texte(meta.organisation_id);
      const payee = objet.payment_status === "paid" || objet.payment_status === "no_payment_required";
      if (!payee) return json(200, { statut: "ignore", motif: "non_paye" });
      const { error } = await service.rpc("activer_offre_stripe", { p_org: org, p_plan: texte(meta.plan), p_lots: Number(meta.lots), p_client: texte(objet.customer), p_abonnement: texte(objet.subscription) });
      if (error) { console.error("stripe activation", error.code, error.message); return json(500, { statut: "erreur" }); }
    } else if (type === "customer.subscription.deleted" || (type === "customer.subscription.updated" && ["canceled", "unpaid", "incomplete_expired"].includes(texte(objet.status)))) {
      const { error } = await service.rpc("arreter_offre_stripe", { p_abonnement: texte(objet.id) });
      if (error) { console.error("stripe arrêt", error.code); return json(500, { statut: "erreur" }); }
    } else if (type === "invoice.payment_failed") {
      console.error("stripe paiement échoué", texte(objet.customer));
    } else {
      return json(200, { statut: "ignore" });
    }
    await service.rpc("noter_evenement_stripe", { p_id: id, p_type: type });
    return json(200, { statut: "recu" });
  } catch (err) {
    console.error("stripe webhook", err instanceof Error ? err.message : err);
    return json(500, { statut: "erreur" });
  }
}
