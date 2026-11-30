import { adresseDe } from "@/components/logements";
import { aujourdhuiParis } from "@/lib/dates";
import { lireLocation, nomLocataires } from "@/lib/locations";
import { documentEnPdf } from "@/lib/quittance-pdf";
import { composerRegularisation } from "@/lib/regularisation";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Décompte de régularisation des charges, avec le détail du prorata, en PDF. Introuvable pour un autre compte (règles d'accès de la base).
export async function GET(_: Request, { params }: { params: Promise<{ id: string; regularisation: string }> }) {
  const { id, regularisation } = await params;
  const c = await contexte();
  const supabase = await supabaseServeur();
  const [location, { data: r }] = await Promise.all([
    lireLocation(id), supabase.from("regularisations").select("*").eq("id", regularisation).eq("bail_id", id).maybeSingle(),
  ]);
  if (!location || !r || r.annulee_le) return new Response("Document introuvable.", { status: 404 });
  const { data: org } = await supabase.from("organisations").select("nom, adresse, code_postal, ville").eq("id", c.organisation.id).maybeSingle();
  const bailleur = { nom: c.marque?.raison_sociale || org?.nom || c.organisation.nom, adresse: adresseDe(c.marque?.adresse ? c.marque : (org ?? { adresse: null, code_postal: null, ville: null })) };
  const logement = adresseDe(location.lot) || location.lot.designation;
  const document = composerRegularisation({ bailleur: bailleur.nom, locataire: nomLocataires(location), logement, regularisation: r, faitLe: aujourdhuiParis() });
  const pdf = await documentEnPdf(document, bailleur, nomLocataires(location), logement, c.marque);
  return new Response(Buffer.from(pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${document.nomFichier}"`, "cache-control": "private, no-store" },
  });
}
