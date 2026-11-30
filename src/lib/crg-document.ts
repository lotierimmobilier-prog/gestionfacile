import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adresseDe } from "@/components/logements";
import { composerCrg, type Crg } from "./crg";
import { aujourdhuiParis } from "./dates";
import type { Habillage } from "./logo-pdf";
import { documentEnPdf } from "./quittance-pdf";

type Proprietaire = { civilite: string | null; prenom: string; nom: string; adresse: string | null; code_postal: string | null; ville: string | null; email?: string | null };
type Ligne = Crg & { mandats: { numero: number; proprietaires: Proprietaire } };

/**
 * Le PDF d'un compte rendu de gestion validé, tel que le propriétaire le reçoit. Rend null s'il n'existe pas, s'il est annulé,
 * ou s'il n'est pas celui d'un compte que l'appelant peut lire (les règles d'accès de la base décident).
 */
export async function pdfCrg(supabase: SupabaseClient, id: string, agence: { nom: string; adresse: string }, marque: Habillage) {
  const { data } = await supabase.from("crg").select("*, mandats(numero, proprietaires(civilite, prenom, nom, email, adresse, code_postal, ville))").eq("id", id).maybeSingle();
  const crg = data as unknown as Ligne | null;
  if (!crg || crg.statut !== "valide") return null;
  const p = crg.mandats.proprietaires;
  const proprietaire = [p.civilite, p.prenom, p.nom].filter(Boolean).join(" ");
  const document = composerCrg({
    numero: crg.numero, mandatNumero: crg.mandats.numero, proprietaire, periodeDebut: crg.periode_debut, periodeFin: crg.periode_fin, faitLe: aujourdhuiParis(),
    encaisseCents: crg.encaisse_cents, depotsGarantieCents: crg.depots_garantie_cents, honorairesHtCents: crg.honoraires_ht_cents, tvaCents: crg.tva_cents,
    depensesCents: crg.depenses_cents, gliCents: crg.gli_cents, netCents: crg.net_cents, reversementCents: crg.reversement_cents,
    tauxHonoraires: Number(crg.detail.taux_honoraires), tauxTva: Number(crg.detail.taux_tva), encaissements: crg.detail.encaissements, depenses: crg.detail.depenses,
    depots_garantie: crg.detail.depots_garantie, base: crg.base_honoraires, assietteCents: crg.assiette_cents, depotDetenteur: crg.depot_garantie_detenteur,
  });
  const pdf = await documentEnPdf(document, agence, proprietaire, adresseDe(p), marque);
  return { pdf, document, crg, proprietaire, email: p.email ?? null };
}
