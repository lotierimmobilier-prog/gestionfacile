import { attestationCafPdf, champsCaf } from "@/lib/attestation-caf";
import { estProprietaire } from "@/lib/droits";
import { contexte } from "@/lib/session";

// Attestation de loyer pour la CAF ou la MSA (Cerfa 10842), préremplie, À LA DEMANDE du propriétaire. ?direct=1 : versement de l'aide au bailleur (avec son IBAN).
export async function GET(requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await contexte();
  // Sur demande seulement, et délivrée par le propriétaire du compte uniquement (jamais par l'équipe, jamais en automatique).
  if (!estProprietaire(c.role)) return new Response("Seul le propriétaire du compte délivre l'attestation CAF.", { status: 403 });
  const q = new URL(requete.url).searchParams;
  let pdf: Uint8Array;
  try {
    const champs = await champsCaf(id, { versementDirect: q.get("direct") === "1", decenceConforme: q.get("decence") !== "0" });
    if (!champs) return new Response("Document introuvable.", { status: 404 });
    pdf = await attestationCafPdf(champs, c.marque);
  } catch (e) {
    console.error("attestation CAF", (e as Error).message);
    return new Response("L'attestation n'a pas pu être préparée pour le moment. Réessayez dans un instant ; si le problème continue, prévenez l'administrateur du site.", { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": 'inline; filename="attestation-loyer-caf.pdf"', "cache-control": "private, no-store" } });
}
