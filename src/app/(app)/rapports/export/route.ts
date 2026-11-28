import { ecrituresEnCsv, type LigneExport } from "@/lib/fiscal";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Écritures validées d'une année, en CSV. Refusé hors des offres qui comprennent l'export.
export async function GET(requete: Request) {
  const annee = Number(new URL(requete.url).searchParams.get("annee"));
  if (!Number.isInteger(annee) || annee < 2000 || annee > 2100) return new Response("Année invalide.", { status: 400 });
  const c = await contexte();
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.rpc("export_ecritures", { p_org: c.organisation.id, p_annee: annee });
  if (error) return new Response("Export indisponible pour ce compte.", { status: error.code === "GF004" ? 403 : 404 });
  return new Response(ecrituresEnCsv((data ?? []) as LigneExport[]), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="ecritures-${annee}.csv"`, "cache-control": "private, no-store" },
  });
}
