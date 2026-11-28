import { pdfRelance, reponsePdf } from "@/lib/documents";

// Lettre de relance en PDF, telle qu'elle a été enregistrée. Introuvable pour un autre compte.
export async function GET(_: Request, { params }: { params: Promise<{ id: string; relance: string }> }) {
  const { id, relance } = await params;
  const d = await pdfRelance(id, relance);
  return d ? reponsePdf(d.pdf, d.nomFichier) : new Response("Document introuvable.", { status: 404 });
}
