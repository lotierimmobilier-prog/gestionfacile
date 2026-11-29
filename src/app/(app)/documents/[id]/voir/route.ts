import { supabaseServeur } from "@/lib/supabase/serveur";

// Lecture à l'écran d'un document. La base vérifie le droit d'accès : le document d'un autre compte est introuvable.
// Servi « inline » pour la visionneuse, sans le « sandbox » du téléchargement (il empêche le lecteur PDF du navigateur de s'afficher) :
// next.config.ts n'y laisse que « default-src none », « frame-ancestors self » et « nosniff » (le fichier reste un PDF vérifié au dépôt).
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Document introuvable.", { status: 404 });
  const supabase = await supabaseServeur();
  const { data } = await supabase.rpc("lire_document", { p_id: id });
  const d = data as { nom: string; base64: string } | null;
  if (!d?.base64) return new Response("Document introuvable.", { status: 404 });
  const nomSur = d.nom.replace(/["\\\r\n]/g, "_");
  return new Response(Buffer.from(d.base64, "base64"), {
    headers: {
      "content-type": "application/pdf", "content-disposition": `inline; filename="${nomSur}"; filename*=UTF-8''${encodeURIComponent(d.nom)}`,
      "x-content-type-options": "nosniff", "cache-control": "private, no-store",
    },
  });
}
