import { lireBilan, lireRapportAgence } from "@/lib/bilan";
import { aujourdhuiParis } from "@/lib/dates";
import { agenceEnCsv, bilanCloisonne, mandantEnCsv } from "@/lib/rapports-agence";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Rapports d'un compte agence en CSV : celui d'UN propriétaire (paramètre « mandat »), ou la vue globale de l'agence sans ce paramètre.
// Mêmes chiffres que l'écran « Rapports » et que le récapitulatif PDF.
export async function GET(requete: Request) {
  const courante = Number(aujourdhuiParis().slice(0, 4));
  const parametres = new URL(requete.url).searchParams;
  const annee = Number(parametres.get("annee"));
  if (!Number.isInteger(annee) || annee < courante - 5 || annee > courante) return new Response("Année invalide.", { status: 400 });
  const c = await contexte();
  if (c.organisation.type !== "agence") return new Response("Ce rapport est réservé aux comptes agence.", { status: 404 });
  const supabase = await supabaseServeur();
  const mandatId = parametres.get("mandat");
  const entetes = { "content-type": "text/csv; charset=utf-8", "cache-control": "private, no-store" };
  if (mandatId) {
    const { bilan, erreur } = await lireBilan(supabase, c.organisation.id, annee, mandatId);
    if (erreur || !bilan?.mandat || !bilanCloisonne(bilan)) return new Response("Propriétaire introuvable pour ce compte.", { status: 404 });
    return new Response(mandantEnCsv(bilan), { headers: { ...entetes, "content-disposition": `attachment; filename="rapport-${annee}-mandat-${bilan.mandat.numero}.csv"` } });
  }
  const rapport = await lireRapportAgence(supabase, c.organisation.id, annee);
  if (!rapport) return new Response("Rapport indisponible pour ce compte.", { status: 404 });
  return new Response(agenceEnCsv(rapport), { headers: { ...entetes, "content-disposition": `attachment; filename="vue-globale-agence-${annee}.csv"` } });
}
