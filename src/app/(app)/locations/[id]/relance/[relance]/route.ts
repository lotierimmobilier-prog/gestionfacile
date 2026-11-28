import { adresseDe } from "@/components/logements";
import { lireLocation, nomLocataires } from "@/lib/locations";
import { documentEnPdf } from "@/lib/quittance-pdf";
import { composerRelance, type Relance } from "@/lib/relances";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Lettre de relance en PDF, telle qu'elle a été enregistrée. Introuvable pour un autre compte.
export async function GET(_: Request, { params }: { params: Promise<{ id: string; relance: string }> }) {
  const { id, relance } = await params;
  const c = await contexte();
  const supabase = await supabaseServeur();
  const [location, { data }] = await Promise.all([
    lireLocation(id), supabase.from("relances").select("*").eq("id", relance).eq("bail_id", id).maybeSingle(),
  ]);
  const r = data as Relance | null;
  if (!location || !r) return new Response("Document introuvable.", { status: 404 });
  const { data: org } = await supabase.from("organisations").select("nom, adresse, code_postal, ville").eq("id", c.organisation.id).maybeSingle();
  const bailleur = { nom: c.marque?.raison_sociale || org?.nom || c.organisation.nom, adresse: adresseDe(c.marque?.adresse ? c.marque : (org ?? { adresse: null, code_postal: null, ville: null })) };
  const logement = adresseDe(location.lot) || location.lot.designation;
  const lettre = composerRelance({ bailleur: bailleur.nom, locataire: nomLocataires(location), logement, niveau: r.niveau, resteCents: r.reste_cents, impayeDepuis: r.impaye_depuis, faitLe: r.date_relance,
    modele: r.modele_corps ? { titre: r.modele_titre ?? "", corps: r.modele_corps } : null });
  const pdf = await documentEnPdf(lettre, bailleur, nomLocataires(location), logement, c.marque?.couleur);
  return new Response(Buffer.from(pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${lettre.nomFichier}"`, "cache-control": "private, no-store" },
  });
}
