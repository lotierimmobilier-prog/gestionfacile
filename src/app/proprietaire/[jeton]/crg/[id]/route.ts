import { adresseDe } from "@/components/logements";
import { composerCrg, type Crg } from "@/lib/crg";
import { aujourdhuiParis } from "@/lib/dates";
import { documentEnPdf } from "@/lib/quittance-pdf";
import { supabaseServeur } from "@/lib/supabase/serveur";

type Reponse = {
  crg: Crg; mandat_numero: number;
  proprietaire: { civilite: string | null; prenom: string; nom: string; adresse: string | null; code_postal: string | null; ville: string | null };
  agence: { nom: string; adresse: string | null; code_postal: string | null; ville: string | null; couleur: string | null; logo_type: string | null; logo_base64: string | null };
};

// Compte rendu de gestion en PDF, téléchargé par le propriétaire avec son lien. Introuvable si le lien n'est pas valable ou si le compte rendu n'est pas le sien.
export async function GET(_: Request, { params }: { params: Promise<{ jeton: string; id: string }> }) {
  const { jeton, id } = await params;
  const { data } = await (await supabaseServeur()).rpc("crg_proprietaire", { p_jeton: jeton, p_crg: id });
  const r = data as Reponse | null;
  if (!r) return new Response("Document introuvable.", { status: 404 });
  const { crg, proprietaire: p, agence: a } = r;
  const nom = [p.civilite, p.prenom, p.nom].filter(Boolean).join(" ");
  const document = composerCrg({
    numero: crg.numero, mandatNumero: r.mandat_numero, proprietaire: nom, periodeDebut: crg.periode_debut, periodeFin: crg.periode_fin, faitLe: aujourdhuiParis(),
    encaisseCents: crg.encaisse_cents, depotsGarantieCents: crg.depots_garantie_cents, honorairesHtCents: crg.honoraires_ht_cents, tvaCents: crg.tva_cents,
    depensesCents: crg.depenses_cents, gliCents: crg.gli_cents, netCents: crg.net_cents, reversementCents: crg.reversement_cents,
    tauxHonoraires: Number(crg.detail.taux_honoraires), tauxTva: Number(crg.detail.taux_tva), encaissements: crg.detail.encaissements, depenses: crg.detail.depenses,
    depots_garantie: crg.detail.depots_garantie, base: crg.base_honoraires, assietteCents: crg.assiette_cents, depotDetenteur: crg.depot_garantie_detenteur,
  });
  const pdf = await documentEnPdf(document, { nom: a.nom, adresse: adresseDe(a) }, nom, adresseDe(p), { couleur: a.couleur, logo_type: a.logo_type, logo_base64: a.logo_base64 });
  return new Response(Buffer.from(pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${document.nomFichier}"`, "cache-control": "private, no-store" },
  });
}
