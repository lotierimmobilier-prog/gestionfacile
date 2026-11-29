import { pdfReprise, reponsePdf } from "@/lib/documents";
import { peutGerer } from "@/lib/droits";
import { lireParametresReprise } from "@/lib/reprise";
import { contexte } from "@/lib/session";

// Congé pour reprise : planning en PDF, d'après les réponses du formulaire de la page « Reprise du logement ».
export async function GET(requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!peutGerer((await contexte()).role)) return new Response("Action non autorisée.", { status: 403 });
  const d = await pdfReprise(id, lireParametresReprise(Object.fromEntries(new URL(requete.url).searchParams)), "planning");
  return d ? reponsePdf(d.pdf, d.nomFichier) : new Response("Document introuvable ou informations incomplètes.", { status: 404 });
}
