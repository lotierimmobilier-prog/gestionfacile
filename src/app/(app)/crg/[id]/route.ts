import { adresseDe } from "@/components/logements";
import { composerCrg, type Crg } from "@/lib/crg";
import { aujourdhuiParis } from "@/lib/dates";
import { documentEnPdf } from "@/lib/quittance-pdf";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Compte rendu de gestion en PDF, adressé au propriétaire. Introuvable pour un autre compte.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await contexte();
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("crg").select("*, mandats(numero, proprietaires(civilite, prenom, nom, adresse, code_postal, ville))").eq("id", id).maybeSingle();
  const crg = data as unknown as (Crg & { mandats: { numero: number; proprietaires: { civilite: string | null; prenom: string; nom: string; adresse: string | null; code_postal: string | null; ville: string | null } } }) | null;
  if (!crg || crg.statut !== "valide") return new Response("Document introuvable.", { status: 404 });
  const p = crg.mandats.proprietaires;
  const proprietaire = [p.civilite, p.prenom, p.nom].filter(Boolean).join(" ");
  const agence = { nom: c.marque?.raison_sociale || c.organisation.nom, adresse: c.marque ? adresseDe(c.marque) : "" };
  const document = composerCrg({
    numero: crg.numero, mandatNumero: crg.mandats.numero, proprietaire, periodeDebut: crg.periode_debut, periodeFin: crg.periode_fin, faitLe: aujourdhuiParis(),
    encaisseCents: crg.encaisse_cents, depotsGarantieCents: crg.depots_garantie_cents, honorairesHtCents: crg.honoraires_ht_cents, tvaCents: crg.tva_cents,
    depensesCents: crg.depenses_cents, gliCents: crg.gli_cents, netCents: crg.net_cents, reversementCents: crg.reversement_cents,
    tauxHonoraires: Number(crg.detail.taux_honoraires), tauxTva: Number(crg.detail.taux_tva), encaissements: crg.detail.encaissements, depenses: crg.detail.depenses,
  });
  const pdf = await documentEnPdf(document, agence, proprietaire, adresseDe(p), c.marque?.couleur);
  return new Response(Buffer.from(pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${document.nomFichier}"`, "cache-control": "private, no-store" },
  });
}
