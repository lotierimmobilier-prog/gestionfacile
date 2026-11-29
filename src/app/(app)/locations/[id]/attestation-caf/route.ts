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
  const champs = await champsCaf(id, { versementDirect: q.get("direct") === "1", decenceConforme: q.get("decence") !== "0" });
  if (!champs) return new Response("Document introuvable.", { status: 404 });
  const pdf = await attestationCafPdf(champs);
  return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": 'inline; filename="attestation-loyer-caf.pdf"', "cache-control": "private, no-store" } });
}
