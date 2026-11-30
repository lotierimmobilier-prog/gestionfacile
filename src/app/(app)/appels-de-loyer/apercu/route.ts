import { envoyerBailGroupe, type BilanGroupes } from "@/lib/envoi-groupe";
import { moisValide, decalerMois, organisationPourAppels } from "@/lib/appels-de-loyer";
import { peutGerer } from "@/lib/droits";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Aperçu en PDF de ce que recevrait le locataire pour le mois choisi : la quittance du mois qui s'achève (si payé) puis l'appel de loyer. Rien n'est envoyé.
export async function GET(requete: Request) {
  const c = await contexte();
  if (!peutGerer(c.role)) return new Response("Accès refusé.", { status: 403 });
  const url = new URL(requete.url), bail = url.searchParams.get("bail") ?? "", mois = moisValide(url.searchParams.get("mois") ?? undefined);
  if (!mois || !/^[0-9a-f-]{36}$/i.test(bail)) return new Response("Demande invalide.", { status: 400 });
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("echeances").select("id, periode_debut").eq("bail_id", bail).eq("nature", "loyer").gte("periode_debut", decalerMois(mois, -1)).lte("periode_debut", mois);
  // Le mois écoulé : l'échéance qui y commence, même si c'est une période au prorata (entrée le 29, sortie le 15…).
  const suivante = (data ?? []).find((e) => e.periode_debut === mois);
  const courante = (data ?? []).filter((e) => (e.periode_debut as string).slice(0, 7) === decalerMois(mois, -1).slice(0, 7)).sort((a, b) => (b.periode_debut as string).localeCompare(a.periode_debut as string))[0];
  if (!suivante) return new Response("Le loyer de ce mois n'est pas encore appelé pour cette location.", { status: 404 });
  const { org, organisationId } = await organisationPourAppels(supabase);
  const apercu: { pdf?: Uint8Array } = {}, bilan: BilanGroupes = { envoyes: 0, echecs: 0, nonConfigure: false };
  await envoyerBailGroupe(supabase, org, { bail_id: bail, organisation_id: organisationId, echeance_courante: (courante?.id as string) ?? null, echeance_suivante: suivante.id as string }, bilan, async () => {}, apercu);
  if (!apercu.pdf) return new Response("Aperçu impossible pour cette location.", { status: 404 });
  return new Response(Buffer.from(apercu.pdf), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="appel-de-loyer-${mois.slice(0, 7)}.pdf"`, "cache-control": "private, no-store" } });
}
