import { adresseDe } from "@/components/logements";
import { lireBilan } from "@/lib/bilan";
import { creditsDeLAnnee } from "@/lib/credits-annee";
import { aujourdhuiParis } from "@/lib/dates";
import { reponsePdf } from "@/lib/documents";
import type { ParametreFiscal } from "@/lib/fiscal";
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
  const [{ bilan: lu, erreur }, { data: p }, { data: org }, credits] = await Promise.all([
    lireBilan(supabase, c.organisation.id, annee),
    supabase.from("parametres_fiscaux").select("*"),
    supabase.from("organisations").select("nom, adresse, code_postal, ville").eq("id", c.organisation.id).maybeSingle(),
    creditsDeLAnnee(supabase, c.organisation.id, annee),
  ]);
  if (erreur) return new Response("Récapitulatif indisponible pour ce compte.", { status: 404 });
  const bilan = lu ?? { annee, lots: [], depenses_sans_logement: {} };
  const bailleur = { nom: c.marque?.raison_sociale || org?.nom || c.organisation.nom, adresse: adresseDe(c.marque?.adresse ? c.marque : (org ?? { adresse: null, code_postal: null, ville: null })) };
  const pdf = await recapitulatifEnPdf(composerRecapitulatif(bilan, (p ?? []) as ParametreFiscal[], bailleur, credits), c.marque, aujourdhuiParis());
  return reponsePdf(pdf, `recapitulatif-${annee}.pdf`);
}
