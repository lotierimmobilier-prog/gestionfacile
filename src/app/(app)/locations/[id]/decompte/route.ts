import { adresseDe } from "@/components/logements";
import { aujourdhuiParis } from "@/lib/dates";
import { composerDecompte, type Decompte } from "@/lib/depart";
import { lireLocation, nomLocataires } from "@/lib/locations";
import { documentEnPdf } from "@/lib/quittance-pdf";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Décompte de sortie en PDF. Introuvable pour un autre compte.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await contexte();
  const supabase = await supabaseServeur();
  const [location, { data: depart }] = await Promise.all([lireLocation(id), supabase.from("departs").select("id").eq("bail_id", id).maybeSingle()]);
  if (!location || !depart) return new Response("Document introuvable.", { status: 404 });
  const { data: k } = await supabase.rpc("simuler_decompte", { p_depart: depart.id });
  const { data: org } = await supabase.from("organisations").select("nom, adresse, code_postal, ville").eq("id", c.organisation.id).maybeSingle();
  const bailleur = { nom: c.marque?.raison_sociale || org?.nom || c.organisation.nom, adresse: adresseDe(c.marque?.adresse ? c.marque : (org ?? { adresse: null, code_postal: null, ville: null })) };
  const logement = adresseDe(location.lot) || location.lot.designation;
  const document = composerDecompte({ bailleur: bailleur.nom, locataire: nomLocataires(location), logement, decompte: k as Decompte, faitLe: aujourdhuiParis() });
  const pdf = await documentEnPdf(document, bailleur, nomLocataires(location), logement, c.marque?.couleur);
  return new Response(Buffer.from(pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${document.nomFichier}"`, "cache-control": "private, no-store" },
  });
}
