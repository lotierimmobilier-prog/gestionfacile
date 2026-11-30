import { adresseDe } from "@/components/logements";
import { lireBilan } from "@/lib/bilan";
import { creditsDeLAnnee } from "@/lib/credits-annee";
import { aujourdhuiParis } from "@/lib/dates";
import { reponsePdf } from "@/lib/documents";
import type { ParametreFiscal } from "@/lib/fiscal";
import { bilanCloisonne, resumerMandant } from "@/lib/rapports-agence";
import { composerRecapitulatif, recapitulatifEnPdf } from "@/lib/recapitulatif";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Récapitulatif annuel en PDF, pour toutes les offres. Les mêmes chiffres que l'écran « Rapports ».
// Compte agence : le récapitulatif est celui d'UN propriétaire (paramètre « mandat »), jamais un mélange de propriétaires.
export async function GET(requete: Request) {
  const courante = Number(aujourdhuiParis().slice(0, 4));
  const parametres = new URL(requete.url).searchParams;
  const annee = Number(parametres.get("annee"));
  if (!Number.isInteger(annee) || annee < courante - 5 || annee > courante) return new Response("Année invalide.", { status: 400 });
  const c = await contexte();
  const supabase = await supabaseServeur();
  const agence = c.organisation.type === "agence";
  const mandatId = agence ? parametres.get("mandat") : null;
  if (agence && !mandatId) return new Response("Choisissez un propriétaire : en compte agence, le récapitulatif se télécharge propriétaire par propriétaire.", { status: 400 });
  const [{ bilan: lu, erreur }, { data: p }, { data: org }, credits, { data: proprio }] = await Promise.all([
    lireBilan(supabase, c.organisation.id, annee, mandatId),
    supabase.from("parametres_fiscaux").select("*"),
    supabase.from("organisations").select("nom, adresse, code_postal, ville").eq("id", c.organisation.id).maybeSingle(),
    creditsDeLAnnee(supabase, c.organisation.id, annee),
    mandatId ? supabase.from("mandats").select("proprietaires(prenom, nom, adresse, code_postal, ville)").eq("id", mandatId).eq("organisation_id", c.organisation.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (erreur) return new Response("Récapitulatif indisponible pour ce compte.", { status: 404 });
  const bilan = lu ?? { annee, lots: [], depenses_sans_logement: {} };
  if (mandatId && (!bilan.mandat || !bilanCloisonne(bilan))) return new Response("Propriétaire introuvable pour ce compte.", { status: 404 });
  const nomAgence = c.marque?.raison_sociale || org?.nom || c.organisation.nom;
  const proprietaire = (proprio as { proprietaires: { prenom: string; nom: string; adresse: string | null; code_postal: string | null; ville: string | null } | null } | null)?.proprietaires;
  const bailleur = mandatId && bilan.mandat
    ? { nom: bilan.mandat.proprietaire, adresse: proprietaire ? adresseDe(proprietaire) : "" }
    : { nom: nomAgence, adresse: adresseDe(c.marque?.adresse ? c.marque : (org ?? { adresse: null, code_postal: null, ville: null })) };
  const recap = composerRecapitulatif(bilan, (p ?? []) as ParametreFiscal[], bailleur, credits);
  if (mandatId && bilan.mandat) {
    const r = resumerMandant(bilan);
    recap.mandat = { numero: bilan.mandat.numero, agence: nomAgence, honorairesHtCents: r.honorairesHtCents, tvaCents: r.tvaCents, nbCrg: r.nbCrg, aReaffecter: bilan.a_reaffecter?.nombre ?? 0 };
  }
  const pdf = await recapitulatifEnPdf(recap, c.marque, aujourdhuiParis());
  return reponsePdf(pdf, mandatId && bilan.mandat ? `recapitulatif-${annee}-mandat-${bilan.mandat.numero}.pdf` : `recapitulatif-${annee}.pdf`);
}
