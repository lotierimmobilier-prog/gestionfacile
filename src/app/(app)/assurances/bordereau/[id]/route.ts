import { adresseDe } from "@/components/logements";
import { euros } from "@/lib/argent";
import { aujourdhuiParis, dateLongue, moisAnnee } from "@/lib/dates";
import { reponsePdf } from "@/lib/documents";
import { peutLire } from "@/lib/droits";
import { documentEnPdf } from "@/lib/quittance-pdf";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Bordereau mensuel de la cotisation GLI, à l'attention de l'assureur. IL N'AFFICHE JAMAIS LA MARGE de l'agence : seuls l'assiette,
// le taux du contrat et la cotisation due à l'assureur y figurent (et jamais les champs « facture » et « marge » du détail).
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await contexte();
  if (!peutLire(c.role) || c.plan.edition !== "pro" || !/^[0-9a-f-]{36}$/.test(id)) return new Response("Document introuvable.", { status: 404 });
  const supabase = await supabaseServeur();
  const { data: k } = await supabase.from("cotisations_gli").select("mois, nb, assiette_cents, total_cents, detail, statut, contrat_id").eq("id", id).maybeSingle();
  if (!k || k.statut === "annulee") return new Response("Document introuvable.", { status: 404 });
  const [{ data: contrat }, { data: org }] = await Promise.all([
    supabase.from("contrats_gli").select("assureur, numero, taux").eq("id", k.contrat_id).maybeSingle(),
    supabase.from("organisations").select("nom, adresse, code_postal, ville").eq("id", c.organisation.id).maybeSingle(),
  ]);
  if (!contrat) return new Response("Document introuvable.", { status: 404 });
  const bailleur = { nom: c.marque?.raison_sociale || org?.nom || c.organisation.nom, adresse: adresseDe(c.marque?.adresse ? c.marque : (org ?? { adresse: null, code_postal: null, ville: null })) };
  const lignes = ((k.detail as { lignes: { lot: string; locataire: string | null; assiette_cents: number; cotisation_cents: number }[] }).lignes ?? [])
    .map((l) => [`${l.locataire ?? "Locataire"}, ${l.lot}`, `${euros(l.assiette_cents)} × ${String(contrat.taux).replace(".", ",")} % = ${euros(l.cotisation_cents)}`] as [string, string]);
  const mois = moisAnnee(k.mois as string);
  const pdf = await documentEnPdf({
    titre: `Bordereau de cotisation, ${mois}`,
    paragraphes: [`Contrat ${contrat.numero}. Garantie des loyers impayés, ${k.nb} location${(k.nb as number) > 1 ? "s" : ""} couverte${(k.nb as number) > 1 ? "s" : ""}.`, `Cotisation calculée au taux du contrat sur le loyer charges comprises appelé en ${mois}.`],
    lignes: [...lignes, ["Total des loyers charges comprises", euros(Number(k.assiette_cents))], ["Cotisation à régler", euros(k.total_cents as number)]],
    mention: `Établi le ${dateLongue(aujourdhuiParis())}.`,
  }, bailleur, contrat.assureur as string, `contrat ${contrat.numero}`, c.marque);
  return reponsePdf(pdf, `bordereau-gli-${(k.mois as string).slice(0, 7)}.pdf`);
}
