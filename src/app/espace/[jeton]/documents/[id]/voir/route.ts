import { supabaseServeur } from "@/lib/supabase/serveur";

// Un document partagé par le bailleur, téléchargé par le locataire avec son lien personnel. La base ne livre que les documents
// partagés de SA location : tout autre identifiant, deviné ou non, répond « introuvable ». Servi « inline » pour la visionneuse ; en-têtes dans next.config.ts.
export async function GET(_: Request, { params }: { params: Promise<{ jeton: string; id: string }> }) {
  const { jeton, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Document introuvable.", { status: 404 });
  const supabase = await supabaseServeur();
  const { data } = await supabase.rpc("lire_document_locataire", { p_jeton: jeton, p_id: id });
  const d = data as { nom: string; base64: string } | null;
  if (!d?.base64) return new Response("Document introuvable.", { status: 404 });
  const nomSur = d.nom.replace(/["\\\r\n]/g, "_");
  return new Response(Buffer.from(d.base64, "base64"), {
    headers: {
      "content-type": "application/pdf", "content-disposition": `inline; filename="${nomSur}"; filename*=UTF-8''${encodeURIComponent(d.nom)}`,
      "x-content-type-options": "nosniff", "cache-control": "private, no-store", "referrer-policy": "no-referrer",
    },
  });
}
