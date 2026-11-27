import { aujourdhuiParis } from "@/lib/dates";
import { adresseDe } from "@/components/logements";
import { lireLocation, nomLocataires } from "@/lib/locations";
import { composerQuittance } from "@/lib/quittance";
import { quittanceEnPdf } from "@/lib/quittance-pdf";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { EcheanceEtat } from "@/lib/types";

// Quittance (échéance soldée) ou reçu (paiement partiel), en PDF. Les règles d'accès de la base
// s'appliquent : un bail ou une échéance d'un autre compte est introuvable.
export async function GET(_: Request, { params }: { params: Promise<{ id: string; echeance: string }> }) {
  const { id, echeance } = await params;
  const c = await contexte();
  const supabase = await supabaseServeur();
  const [location, { data }] = await Promise.all([
    lireLocation(id), supabase.from("echeances_etat").select("*").eq("id", echeance).eq("bail_id", id).maybeSingle(),
  ]);
  const e = data as EcheanceEtat | null;
  if (!location || !e || e.paye_cents <= 0) return new Response("Document introuvable.", { status: 404 });

  const { data: org } = await supabase.from("organisations").select("nom, adresse, code_postal, ville").eq("id", c.organisation.id).maybeSingle();
  const bailleur = { nom: c.marque?.raison_sociale || org?.nom || c.organisation.nom, adresse: adresseDe(c.marque?.adresse ? c.marque : (org ?? { adresse: null, code_postal: null, ville: null })) };
  const locataire = nomLocataires(location);
  const logement = adresseDe(location.lot) || location.lot.designation;
  const q = composerQuittance({
    bailleur, locataire, logement, periodeDebut: e.periode_debut, periodeFin: e.periode_fin,
    loyerCents: e.loyer_cents, chargesCents: e.charges_cents, payeCents: e.paye_cents, statut: e.statut,
    modeCharges: location.mode_charges, faitLe: aujourdhuiParis(),
  });
  const pdf = await quittanceEnPdf(q, bailleur, locataire, logement, c.marque?.couleur);
  return new Response(Buffer.from(pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${q.nomFichier}"`, "cache-control": "private, no-store" },
  });
}
