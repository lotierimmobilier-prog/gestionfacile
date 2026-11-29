import { adresseDe } from "@/components/logements";
import { aujourdhuiParis } from "@/lib/dates";
import { lireLocation, nomLocataires } from "@/lib/locations";
import { documentEnPdf } from "@/lib/quittance-pdf";
import { composerLettreRevision, type Revision } from "@/lib/revision";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Lettre de révision du loyer, en PDF. Introuvable pour un autre compte (règles d'accès de la base).
export async function GET(_: Request, { params }: { params: Promise<{ id: string; revision: string }> }) {
  const { id, revision } = await params;
  const c = await contexte();
  const supabase = await supabaseServeur();
  const [location, { data }] = await Promise.all([
    lireLocation(id), supabase.from("revisions").select("*").eq("id", revision).eq("bail_id", id).maybeSingle(),
  ]);
  const r = data as Revision | null;
  if (!location || !r || r.annulee_le) return new Response("Document introuvable.", { status: 404 });
  const { data: org } = await supabase.from("organisations").select("nom, adresse, code_postal, ville").eq("id", c.organisation.id).maybeSingle();
  const bailleur = { nom: c.marque?.raison_sociale || org?.nom || c.organisation.nom, adresse: adresseDe(c.marque?.adresse ? c.marque : (org ?? { adresse: null, code_postal: null, ville: null })) };
  const logement = adresseDe(location.lot) || location.lot.designation;
  const lettre = composerLettreRevision({
    bailleur: bailleur.nom, locataire: nomLocataires(location), logement, trimestre: r.trimestre,
    anneeAncienne: r.annee_ancienne, anneeNouvelle: r.annee_nouvelle, indiceAncien: Number(r.indice_ancien), indiceNouveau: Number(r.indice_nouveau),
    ancienLoyerCents: r.ancien_loyer_cents, nouveauLoyerCents: r.nouveau_loyer_cents, chargesCents: location.charges_cents,
    demandeeLe: r.demandee_le, faitLe: aujourdhuiParis(), indiceCode: r.indice_code,
  });
  const pdf = await documentEnPdf(lettre, bailleur, nomLocataires(location), logement, c.marque);
  return new Response(Buffer.from(pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${lettre.nomFichier}"`, "cache-control": "private, no-store" },
  });
}
