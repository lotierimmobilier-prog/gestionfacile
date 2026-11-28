import { adresseDe } from "@/components/logements";
import { aujourdhuiParis } from "@/lib/dates";
import { composerQuittance } from "@/lib/quittance";
import { quittanceEnPdf } from "@/lib/quittance-pdf";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Espace } from "../../page";

// Quittance ou reçu téléchargé par le locataire avec son lien. Seules ses propres échéances sont accessibles.
export async function GET(_: Request, { params }: { params: Promise<{ jeton: string; echeance: string }> }) {
  const { jeton, echeance } = await params;
  const supabase = await supabaseServeur();
  const { data } = await supabase.rpc("espace_locataire", { p_jeton: jeton });
  const e = data as Espace | null;
  const x = e?.echeances.find((y) => y.id === echeance && y.nature === "loyer" && y.paye_cents > 0);
  if (!e || !x) return new Response("Document introuvable.", { status: 404 });
  const bailleur = { nom: e.bailleur.nom, adresse: adresseDe(e.bailleur) };
  const logement = adresseDe(e.logement) || e.logement.designation;
  const q = composerQuittance({ bailleur, locataire: e.locataire, logement, periodeDebut: x.periode_debut, periodeFin: x.periode_fin,
    loyerCents: x.loyer_cents, chargesCents: x.charges_cents, payeCents: x.paye_cents, statut: x.statut, modeCharges: e.mode_charges, faitLe: aujourdhuiParis() });
  const pdf = await quittanceEnPdf(q, bailleur, e.locataire, logement, e.bailleur.couleur);
  return new Response(Buffer.from(pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${q.nomFichier}"`, "cache-control": "private, no-store" },
  });
}
