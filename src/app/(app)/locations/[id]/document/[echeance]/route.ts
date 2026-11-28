import { pdfQuittance, reponsePdf } from "@/lib/documents";

// Quittance (échéance soldée) ou reçu (paiement partiel), en PDF. Introuvable pour un autre compte.
export async function GET(_: Request, { params }: { params: Promise<{ id: string; echeance: string }> }) {
  const { id, echeance } = await params;
  const d = await pdfQuittance(id, echeance);
  return d ? reponsePdf(d.pdf, d.nomFichier) : new Response("Document introuvable.", { status: 404 });
}
