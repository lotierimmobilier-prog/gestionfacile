import { adresseDe } from "@/components/logements";
import { pdfCrg } from "@/lib/crg-document";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Compte rendu de gestion en PDF, adressé au propriétaire. Introuvable pour un autre compte.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await contexte();
  const supabase = await supabaseServeur();
  const agence = { nom: c.marque?.raison_sociale || c.organisation.nom, adresse: c.marque ? adresseDe(c.marque) : "" };
  const r = await pdfCrg(supabase, id, agence, c.marque);
  if (!r) return new Response("Document introuvable.", { status: 404 });
  return new Response(Buffer.from(r.pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${r.document.nomFichier}"`, "cache-control": "private, no-store" },
  });
}
