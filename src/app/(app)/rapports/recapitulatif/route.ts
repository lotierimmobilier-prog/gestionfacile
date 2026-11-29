import { adresseDe } from "@/components/logements";
import { aujourdhuiParis } from "@/lib/dates";
import { reponsePdf } from "@/lib/documents";
import type { Bilan, ParametreFiscal } from "@/lib/fiscal";
import { composerRecapitulatif, recapitulatifEnPdf } from "@/lib/recapitulatif";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Récapitulatif annuel en PDF, pour toutes les offres. Les mêmes chiffres que l'écran « Rapports ».
export async function GET(requete: Request) {
  const courante = Number(aujourdhuiParis().slice(0, 4));
  const annee = Number(new URL(requete.url).searchParams.get("annee"));
  if (!Number.isInteger(annee) || annee < courante - 5 || annee > courante) return new Response("Année invalide.", { status: 400 });
  const c = await contexte();
  const supabase = await supabaseServeur();
  const [{ data: k, error }, { data: p }, { data: org }] = await Promise.all([
    supabase.rpc("bilan_annuel", { p_org: c.organisation.id, p_annee: annee }),
    supabase.from("parametres_fiscaux").select("*"),
    supabase.from("organisations").select("nom, adresse, code_postal, ville").eq("id", c.organisation.id).maybeSingle(),
  ]);
  if (error) return new Response("Récapitulatif indisponible pour ce compte.", { status: 404 });
  const bilan = (k ?? { annee, lots: [], depenses_sans_logement: {} }) as Bilan;
  const bailleur = { nom: c.marque?.raison_sociale || org?.nom || c.organisation.nom, adresse: adresseDe(c.marque?.adresse ? c.marque : (org ?? { adresse: null, code_postal: null, ville: null })) };
  const pdf = await recapitulatifEnPdf(composerRecapitulatif(bilan, (p ?? []) as ParametreFiscal[], bailleur), c.marque?.couleur, aujourdhuiParis());
  return reponsePdf(pdf, `recapitulatif-${annee}.pdf`);
}
