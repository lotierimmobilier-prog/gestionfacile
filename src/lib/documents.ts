import "server-only";
import { adresseDe } from "@/components/logements";
import { bailleurDuLot } from "./bailleur";
import { aujourdhuiParis } from "./dates";
import { montantsParLocataire, partsDuBail, repartirMontant } from "./colocation";
import { lirePartsAide } from "./part-aide";
import { lireLocation, nomLocataires } from "./locations";
import { composerQuittance } from "./quittance";
import type { Habillage } from "./logo-pdf";
import { documentEnPdf, quittanceEnPdf } from "./quittance-pdf";
import { composerLettreRevision, type Revision } from "./revision";
import { composerLettreReprise, composerLettreVente, composerPlanningReprise, erreurReprise, planningReprise, type ParametresReprise } from "./reprise";
import { composerDecompte, type Decompte } from "./depart";
import { composerRegularisation } from "./regularisation";
import { composerRelance, type Relance } from "./relances";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";
import type { EcheanceEtat } from "./types";

// Fabrique des documents PDF d'une location, commune au téléchargement et à l'envoi par e-mail.
// Les règles d'accès de la base s'appliquent : un document d'un autre compte est introuvable.
async function cadre(bailId: string) {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const location = await lireLocation(bailId);
  if (!location) return null;
  const { data: org } = await supabase.from("organisations").select("nom, adresse, code_postal, ville").eq("id", c.organisation.id).maybeSingle();
  const duCompte = { nom: c.marque?.raison_sociale || org?.nom || c.organisation.nom, adresse: adresseDe(c.marque?.adresse ? c.marque : (org ?? { adresse: null, code_postal: null, ville: null })) };
  // Sur un compte d'agence, le bailleur du document est le propriétaire du logement (mandant).
  const bailleur = c.organisation.type === "agence" ? await bailleurDuLot(supabase, location.lot_id, duCompte) : duCompte;
  return { c, supabase, location, bailleur, locataire: nomLocataires(location), logement: adresseDe(location.lot) || location.lot.designation };
}

/** Quittance d'une échéance. Avec `locataireId` et une répartition réglée, quittance de la seule part de ce colocataire (échéance soldée uniquement). */
export async function pdfQuittance(bailId: string, echeanceId: string, locataireId?: string | null) {
  const k = await cadre(bailId);
  if (!k) return null;
  const { data } = await k.supabase.from("echeances_etat").select("*").eq("id", echeanceId).eq("bail_id", bailId).maybeSingle();
  const e = data as EcheanceEtat | null;
  if (!e || e.paye_cents <= 0 || e.nature !== "loyer") return null;
  let locataire = k.locataire, loyerCents = e.loyer_cents, chargesCents = e.charges_cents, payeCents = e.paye_cents;
  if (locataireId) {
    const part = montantsParLocataire(e.loyer_cents, e.charges_cents, k.location.locataires)?.get(locataireId);
    const p = k.location.locataires.find((x) => x.id === locataireId);
    // Pas de répartition, ou échéance non soldée : on ne délivre pas de quittance partielle par personne.
    if (!part || !p || e.statut !== "paye") return null;
    locataire = [p.prenom, p.nom].filter(Boolean).join(" ") || "Locataire";
    loyerCents = part.loyerCents; chargesCents = part.chargesCents; payeCents = part.loyerCents + part.chargesCents;
  }
  // Qui a payé : la part versée par la CAF ou la MSA figure sur la quittance, séparée de celle du locataire (répartie entre colocataires si la répartition est réglée).
  const aide = (await lirePartsAide(k.supabase, [bailId])).get(echeanceId) ?? null;
  const repartition = partsDuBail(k.location.locataires);
  const aideCents = aide && locataireId && repartition ? (repartirMontant(aide.aideCents, repartition).get(locataireId) ?? 0) : (aide?.aideCents ?? 0);
  const q = composerQuittance({
    bailleur: k.bailleur, locataire, logement: k.logement, periodeDebut: e.periode_debut, periodeFin: e.periode_fin,
    loyerCents, chargesCents, payeCents, statut: e.statut,
    modeCharges: k.location.mode_charges, faitLe: aujourdhuiParis(), aideCents, aideOrganisme: aide?.organisme ?? k.location.aide_organisme,
  });
  const nomFichier = locataireId ? q.nomFichier.replace(".pdf", `-${locataire.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.pdf`) : q.nomFichier;
  return { ...k, echeance: e, nomFichier, pdf: await quittanceEnPdf(q, k.bailleur, locataire, k.logement, k.c.marque) };
}

/** Lettre de relance, à partir de données déjà lues : sert aussi au passage automatique, sans session. */
export async function fabriquerRelance(d: { bailleur: { nom: string; adresse: string }; locataire: string; logement: string; relance: Relance; marque?: Habillage }) {
  const r = d.relance;
  const lettre = composerRelance({ bailleur: d.bailleur.nom, locataire: d.locataire, logement: d.logement, niveau: r.niveau, resteCents: r.reste_cents, impayeDepuis: r.impaye_depuis, faitLe: r.date_relance,
    modele: r.modele_corps ? { titre: r.modele_titre ?? "", corps: r.modele_corps } : null });
  return { titre: lettre.titre, nomFichier: lettre.nomFichier, pdf: await documentEnPdf(lettre, d.bailleur, d.locataire, d.logement, d.marque) };
}

export async function pdfRelance(bailId: string, relanceId: string) {
  const k = await cadre(bailId);
  if (!k) return null;
  const { data } = await k.supabase.from("relances").select("*").eq("id", relanceId).eq("bail_id", bailId).maybeSingle();
  const r = data as Relance | null;
  if (!r) return null;
  return { ...k, relance: r, ...(await fabriquerRelance({ bailleur: k.bailleur, locataire: k.locataire, logement: k.logement, relance: r, marque: k.c.marque })) };
}

export const reponsePdf = (pdf: Uint8Array, nomFichier: string) => new Response(Buffer.from(pdf), {
  headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${nomFichier}"`, "cache-control": "private, no-store" },
});


/** Lettre de révision du loyer, à partir de données déjà lues : sert au téléchargement, à l'envoi à la main et au passage de nuit. */
export async function fabriquerLettreRevision(d: { bailleur: { nom: string; adresse: string }; locataire: string; logement: string; chargesCents: number; revision: Revision; marque?: Habillage }) {
  const r = d.revision;
  const lettre = composerLettreRevision({
    bailleur: d.bailleur.nom, locataire: d.locataire, logement: d.logement, trimestre: r.trimestre, anneeAncienne: r.annee_ancienne, anneeNouvelle: r.annee_nouvelle,
    indiceAncien: Number(r.indice_ancien), indiceNouveau: Number(r.indice_nouveau), ancienLoyerCents: r.ancien_loyer_cents, nouveauLoyerCents: r.nouveau_loyer_cents,
    chargesCents: d.chargesCents, demandeeLe: r.demandee_le, faitLe: aujourdhuiParis(), indiceCode: r.indice_code,
  });
  return { nomFichier: lettre.nomFichier, pdf: await documentEnPdf(lettre, d.bailleur, d.locataire, d.logement, d.marque) };
}

export async function pdfRevision(bailId: string, revisionId: string) {
  const k = await cadre(bailId);
  if (!k) return null;
  const { data } = await k.supabase.from("revisions").select("*").eq("id", revisionId).eq("bail_id", bailId).maybeSingle();
  const r = data as Revision | null;
  if (!r || r.annulee_le) return null;
  return { ...k, ...(await fabriquerLettreRevision({ bailleur: k.bailleur, locataire: k.locataire, logement: k.logement, chargesCents: k.location.charges_cents, revision: r, marque: k.c.marque })) };
}

/** Décompte de régularisation des charges (avec le détail du prorata) ; `regularisationId` est la référence de l'envoi. */
export async function pdfRegularisation(bailId: string, regularisationId: string) {
  const k = await cadre(bailId);
  if (!k) return null;
  const { data: r } = await k.supabase.from("regularisations").select("*").eq("id", regularisationId).eq("bail_id", bailId).maybeSingle();
  if (!r || r.annulee_le) return null;
  const document = composerRegularisation({ bailleur: k.bailleur.nom, locataire: k.locataire, logement: k.logement, regularisation: r, faitLe: aujourdhuiParis() });
  return { ...k, titre: document.titre, nomFichier: document.nomFichier, pdf: await documentEnPdf(document, k.bailleur, k.locataire, k.logement, k.c.marque) };
}

/** Décompte de sortie ; `departId` est la référence tracée de l'envoi. */
export async function pdfDecompte(bailId: string, departId: string) {
  const k = await cadre(bailId);
  if (!k) return null;
  const { data: depart } = await k.supabase.from("departs").select("id, nouvelle_adresse, nouveau_code_postal, nouvelle_ville").eq("id", departId).eq("bail_id", bailId).maybeSingle();
  if (!depart) return null;
  const { data: decompte } = await k.supabase.rpc("simuler_decompte", { p_depart: depart.id });
  const document = composerDecompte({ bailleur: k.bailleur.nom, locataire: k.locataire, logement: k.logement, decompte: decompte as Decompte, faitLe: aujourdhuiParis() });
  const envoi = adresseDe({ adresse: depart.nouvelle_adresse, code_postal: depart.nouveau_code_postal, ville: depart.nouvelle_ville }) || k.logement;
  return { ...k, nomFichier: document.nomFichier, pdf: await documentEnPdf(document, k.bailleur, k.locataire, envoi, k.c.marque) };
}


/** Congé pour reprise : la lettre au locataire ou le planning pour le bailleur. Seulement pour une location vide ou meublée en cours. */
export async function pdfReprise(bailId: string, p: ParametresReprise, quoi: "lettre" | "planning") {
  const k = await cadre(bailId);
  if (!k || k.location.statut !== "actif" || (k.location.type !== "vide" && k.location.type !== "meuble") || erreurReprise(p, k.location.type)) return null;
  const planning = planningReprise({ motif: p.motif, type: k.location.type, dateDebut: k.location.date_debut, dateFin: k.location.date_fin, societe: k.c.organisation.type === "sci", aujourdhui: aujourdhuiParis(), remise: p.remise });
  const courrier = quoi === "lettre" && p.motif === "vente"
    ? composerLettreVente({ bailleur: k.bailleur.nom, locataire: k.locataire, logement: k.logement, type: k.location.type, dateBail: k.location.date_debut, planning, mode: p.mode, prixCents: p.prixCents, conditions: p.conditions })
    : quoi === "lettre"
    ? composerLettreReprise({ bailleur: k.bailleur.nom, locataire: k.locataire, logement: k.logement, type: k.location.type, dateBail: k.location.date_debut, planning, beneficiaire: p.beneficiaire, nomBeneficiaire: p.nom, adresseBeneficiaire: p.adresse, mode: p.mode })
    : composerPlanningReprise({ bailleur: k.bailleur.nom, locataire: k.locataire, logement: k.logement, planning, faitLe: aujourdhuiParis() });
  return { nomFichier: courrier.nomFichier, pdf: await documentEnPdf(courrier, k.bailleur, k.locataire, k.logement, k.c.marque) };
}
