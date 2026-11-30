"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServeur } from "./supabase/serveur";
import { contexte } from "./session";
import { lireErreur } from "./erreurs";
import { messageMontant, versCentimes } from "./saisie";
import { aujourdhuiParis, periodeLisible } from "./dates";
import type { Retour } from "./actions-compte";
import { courrielCrg } from "./courriel";
import { envoyerCourriel } from "./courriel-envoi";
import { BASES_HONORAIRES, DETENTEURS_DEPOT } from "./crg";
import { pdfCrg } from "./crg-document";
import { envoyerParLot, recapitulatifLot, type BilanEnvoi, type CrgAEnvoyer, type ResultatGeneration } from "./crg-lot";
import { peutComptabiliser, peutGerer } from "./droits";
import { adresseDe } from "@/components/logements";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Crée un propriétaire et son mandat de gestion en une fois. */
export async function creerMandat(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  if (!texte(f, "nom")) return { erreur: "Indiquez le nom du propriétaire ou sa raison sociale." };
  if (!DATE.test(texte(f, "date_debut"))) return { erreur: "Indiquez la date de prise d'effet du mandat." };
  const taux = Number(texte(f, "taux").replace(",", "."));
  if (!(taux >= 0 && taux <= 30)) return { erreur: "Le taux d'honoraires se situe entre 0 et 30 %. Exemple : 7 ou 6,5." };
  // La base des honoraires et le détenteur du dépôt de garantie sont des clauses du mandat : choix explicite, pas de valeur devinée.
  const base = texte(f, "base"), detenteur = texte(f, "detenteur");
  if (!BASES_HONORAIRES.some((b) => b.code === base)) return { erreur: "Choisissez la base des honoraires : loyer hors charges ou loyer charges comprises." };
  if (!DETENTEURS_DEPOT.some((d) => d.code === detenteur)) return { erreur: "Indiquez qui conserve le dépôt de garantie : l'agence ou le propriétaire." };
  const supabase = await supabaseServeur();
  const { data: proprietaire, error } = await supabase.rpc("creer_proprietaire", { p_org: organisation.id, p_donnees: {
    civilite: texte(f, "civilite"), prenom: texte(f, "prenom"), nom: texte(f, "nom"), email: texte(f, "email"),
    adresse: texte(f, "adresse"), code_postal: texte(f, "code_postal"), ville: texte(f, "ville") } });
  if (error) return { erreur: lireErreur(error).message };
  const { error: e2 } = await supabase.rpc("creer_mandat_avec_options", { p_proprietaire: proprietaire, p_date_debut: texte(f, "date_debut"), p_taux: taux, p_tva: 20, p_base: base, p_detenteur: detenteur });
  if (e2) return { erreur: lireErreur(e2).message };
  revalidatePath("/", "layout");
  return { info: "Le mandat est inscrit au registre." };
}

/**
 * Change la base des honoraires et/ou le détenteur du dépôt de garantie d'un mandat. Cela vaut pour les comptes rendus établis ensuite :
 * un compte rendu déjà émis garde sa base et ses montants, il ne se recalcule jamais.
 */
export async function modifierOptionsMandat(_: Retour, f: FormData): Promise<Retour> {
  const base = texte(f, "base"), detenteur = texte(f, "detenteur");
  if (!BASES_HONORAIRES.some((b) => b.code === base)) return { erreur: "Choisissez la base des honoraires." };
  if (!DETENTEURS_DEPOT.some((d) => d.code === detenteur)) return { erreur: "Indiquez qui conserve le dépôt de garantie." };
  const { error } = await (await supabaseServeur()).rpc("modifier_options_mandat", { p_mandat: texte(f, "mandat"), p_base: base, p_detenteur: detenteur });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Mandat mis à jour. Cela vaut pour les prochains comptes rendus ; ceux déjà établis ne changent pas." };
}

export async function rattacherLot(_: Retour, f: FormData): Promise<Retour> {
  if (!texte(f, "lot")) return { erreur: "Choisissez le logement à rattacher." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("rattacher_lot", { p_lot: texte(f, "lot"), p_mandat: texte(f, "mandat") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Logement rattaché au mandat." };
}

export async function validerCrg(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("valider_crg", { p_mandat: texte(f, "mandat"), p_debut: texte(f, "debut"), p_fin: texte(f, "fin") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  redirect("/crg");
}

export async function annulerCrg(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_crg", { p_crg: texte(f, "crg") });
  revalidatePath("/", "layout");
}

export async function encaisserDepot(_: Retour, f: FormData): Promise<Retour> {
  const montant = versCentimes(texte(f, "montant"));
  if (montant === null || montant <= 0) return { erreur: messageMontant(texte(f, "montant"), "Le dépôt de garantie doit être un montant positif.", "Indiquez le montant du dépôt reçu.") };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_depot_garantie", {
    p_bail: texte(f, "bail"), p_montant_cents: montant, p_date: texte(f, "date") || aujourdhuiParis(), p_mode: texte(f, "mode") || "virement" });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Dépôt de garantie enregistré." };
}

export async function creerContratGli(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  if (!texte(f, "assureur") || !texte(f, "numero")) return { erreur: "Indiquez l'assureur et le numéro du contrat." };
  const tauxGli = Number(texte(f, "taux").replace(",", "."));
  if (!(tauxGli > 0 && tauxGli <= 10)) return { erreur: "Le taux de cotisation se situe entre 0 et 10 %. Exemple : 2,5." };
  if (!DATE.test(texte(f, "date_debut"))) return { erreur: "Indiquez la date d'effet du contrat." };
  const marge = texte(f, "marge") ? Number(texte(f, "marge").replace(",", ".")) : 0;
  if (!(marge >= 0 && tauxGli + marge <= 15)) return { erreur: "La marge ne peut pas être négative, et le taux facturé (cotisation et marge) ne peut pas dépasser 15 %." };
  const supabase = await supabaseServeur();
  const { data: contrat, error } = await supabase.rpc("creer_contrat_gli", { p_org: organisation.id, p_assureur: texte(f, "assureur"), p_numero: texte(f, "numero"), p_taux: tauxGli, p_date_debut: texte(f, "date_debut") });
  if (error) return { erreur: lireErreur(error).message };
  if (marge > 0) {
    const m = await supabase.rpc("regler_marge_gli", { p_contrat: contrat as string, p_marge: marge });
    if (m.error) { revalidatePath("/", "layout"); return { erreur: `Contrat enregistré, mais la marge n'a pas pu l'être : ${lireErreur(m.error).message}` }; }
  }
  revalidatePath("/", "layout");
  return { info: "Contrat enregistré." };
}

/** Change la marge de l'agence pour les cotisations à venir ; celles déjà établies gardent la leur. */
export async function reglerMargeGli(_: Retour, f: FormData): Promise<Retour> {
  const marge = texte(f, "marge") ? Number(texte(f, "marge").replace(",", ".")) : 0;
  if (!(marge >= 0 && marge <= 15)) return { erreur: "Indiquez la marge en points de pourcentage. Exemple : 0,5." };
  const { error } = await (await supabaseServeur()).rpc("regler_marge_gli", { p_contrat: texte(f, "contrat"), p_marge: marge });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Marge enregistrée pour les prochaines cotisations." };
}

export async function adhererGli(_: Retour, f: FormData): Promise<Retour> {
  if (!texte(f, "bail")) return { erreur: "Choisissez la location à couvrir." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("adherer_gli", { p_bail: texte(f, "bail"), p_contrat: texte(f, "contrat"), p_date: texte(f, "date") || aujourdhuiParis() });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Location couverte." };
}

export async function resilierGli(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("resilier_gli", { p_bail: texte(f, "bail"), p_date: aujourdhuiParis() });
  revalidatePath("/", "layout");
}

export async function validerCotisationGli(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("valider_cotisation_gli", { p_contrat: texte(f, "contrat"), p_mois: texte(f, "mois") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  redirect("/assurances");
}

export async function payerCotisationGli(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("payer_cotisation_gli", { p_cotisation: texte(f, "cotisation"), p_date: texte(f, "date") || aujourdhuiParis() });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Cotisation payée." };
}

export async function annulerCotisationGli(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_cotisation_gli", { p_cotisation: texte(f, "cotisation") });
  revalidatePath("/", "layout");
}

/** Corrige l'identité ou les coordonnées d'un propriétaire (mandant). Les règles d'accès de la base décident qui le peut. */
export async function modifierProprietaire(_: Retour, f: FormData): Promise<Retour> {
  const nom = texte(f, "nom"), email = texte(f, "email").toLowerCase();
  if (!nom) return { erreur: "Indiquez le nom du propriétaire ou sa raison sociale." };
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { erreur: "Cette adresse e-mail n'est pas valide. Exemple : camille.durand@exemple.fr" };
  const codePostal = texte(f, "code_postal");
  if (codePostal && !/^\d{5}$/.test(codePostal)) return { erreur: "Le code postal comporte 5 chiffres." };
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.from("proprietaires").update({
    civilite: texte(f, "civilite") || null, prenom: texte(f, "prenom"), nom, email: email || null, telephone: texte(f, "telephone") || null,
    adresse: texte(f, "adresse") || null, code_postal: codePostal || null, ville: texte(f, "ville") || null,
  }).eq("id", texte(f, "proprietaire")).select("id");
  if (error) return { erreur: lireErreur(error).message };
  if (!data?.length) return { erreur: "Votre rôle ne permet pas cette action." };
  revalidatePath("/", "layout");
  return { info: "Propriétaire mis à jour." };
}

// Comptes rendus en lot ------------------------------------------------------------------------------------------------------------------

type PretAEnvoyer = CrgAEnvoyer & { periodeDebut: string; periodeFin: string; mandatNumero: number };

/** Les comptes rendus validés qui chevauchent la période (ou tous, sans période) et qui n'ont pas encore été remis au propriétaire. */
async function crgAEnvoyer(supabase: Awaited<ReturnType<typeof supabaseServeur>>, organisation: string, debut?: string, fin?: string): Promise<PretAEnvoyer[]> {
  let q = supabase.from("crg").select("id, numero, periode_debut, periode_fin, mandats(numero, proprietaires(id, civilite, prenom, nom, email))")
    .eq("organisation_id", organisation).eq("statut", "valide").order("numero");
  if (debut && fin) q = q.lte("periode_debut", fin).gte("periode_fin", debut);
  const [{ data: crgs }, { data: etats }, { data: avecAcces }] = await Promise.all([
    q,
    supabase.from("crg_envoi_etat").select("crg_id, statut_envoi").eq("organisation_id", organisation),
    supabase.rpc("proprietaires_avec_acces", { p_org: organisation }),
  ]);
  const etat = new Map((etats ?? []).map((e) => [e.crg_id as string, e.statut_envoi as string]));
  const acces = new Set((avecAcces ?? []) as string[]);
  type Ligne = { id: string; numero: number; periode_debut: string; periode_fin: string; mandats: { numero: number; proprietaires: { id: string; civilite: string | null; prenom: string; nom: string; email: string | null } } };
  return ((crgs ?? []) as unknown as Ligne[]).filter((c) => (etat.get(c.id) ?? "a_envoyer") !== "envoye").map((c) => ({
    crgId: c.id, numero: c.numero, email: c.mandats.proprietaires.email,
    proprietaire: [c.mandats.proprietaires.civilite, c.mandats.proprietaires.prenom, c.mandats.proprietaires.nom].filter(Boolean).join(" "),
    statutEnvoi: (etat.get(c.id) ?? "a_envoyer") as CrgAEnvoyer["statutEnvoi"], espaceActif: acces.has(c.mandats.proprietaires.id),
    periodeDebut: c.periode_debut, periodeFin: c.periode_fin, mandatNumero: c.mandats.numero,
  }));
}

/** Remet par e-mail les comptes rendus donnés. Sans envoi d'e-mails configuré, rien n'est marqué envoyé : ils restent « à envoyer ». */
async function remettreCrg(supabase: Awaited<ReturnType<typeof supabaseServeur>>, items: PretAEnvoyer[]): Promise<BilanEnvoi> {
  const c = await contexte();
  const nomAgence = c.marque?.raison_sociale || c.organisation.nom;
  const agence = { nom: nomAgence, adresse: c.marque ? adresseDe(c.marque) : "" };
  const parId = new Map(items.map((i) => [i.crgId, i]));
  return envoyerParLot(
    items,
    async (item) => {
      const r = await pdfCrg(supabase, item.crgId, agence, c.marque);
      if (!r) throw new Error("compte rendu introuvable");
      const m = courrielCrg({ agence: nomAgence, periode: periodeLisible(r.crg.periode_debut, r.crg.periode_fin), numeroMandat: parId.get(item.crgId)!.mandatNumero, espaceActif: item.espaceActif });
      return envoyerCourriel({ ...m, a: item.email, bailleur: nomAgence, repondreA: c.marque?.email_contact || c.email, piece: { nom: r.document.nomFichier, contenu: r.pdf } });
    },
    async (item, etat) => {
      const { error } = await supabase.rpc("tracer_envoi_crg", { p_crg: item.crgId, p_destinataire: etat === "sans_adresse" ? null : item.email, p_statut: etat, p_depose_espace: item.espaceActif });
      if (error) throw new Error(error.code ?? "trace");
    },
  );
}

const periodeDeLaSaisie = (f: FormData): { debut: string; fin: string } | { erreur: string } => {
  const debut = texte(f, "debut"), fin = texte(f, "fin");
  if (!DATE.test(debut) || !DATE.test(fin)) return { erreur: "Indiquez le début et la fin de la période." };
  if (fin < debut) return { erreur: "La fin de la période précède son début." };
  return { debut, fin };
};

/**
 * Génère d'un coup les comptes rendus de tous les mandats d'une période. Un mandat déjà couvert est ignoré et signalé, jamais de doublon ;
 * un mandat sans mouvement n'est pas généré (sauf demande). Avec « envoyer », les comptes rendus de la période partent ensuite par e-mail.
 */
export async function genererCrgLot(_: Retour, f: FormData): Promise<Retour> {
  const { organisation, role } = await contexte();
  if (!peutComptabiliser(role)) return { erreur: "Votre rôle ne permet pas de valider des comptes rendus." };
  const p = periodeDeLaSaisie(f);
  if ("erreur" in p) return p;
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.rpc("generer_crg_lot", { p_org: organisation.id, p_debut: p.debut, p_fin: p.fin, p_inclure_vides: f.get("vides") === "on" });
  if (error) return { erreur: lireErreur(error).message };
  const resultat = data as ResultatGeneration;
  let bilan: BilanEnvoi | null = null;
  const envoiDemande = f.get("envoyer") === "on";
  if (envoiDemande) bilan = await remettreCrg(supabase, await crgAEnvoyer(supabase, organisation.id, p.debut, p.fin));
  revalidatePath("/", "layout");
  return { info: recapitulatifLot(resultat, bilan, envoiDemande) };
}

/** Envoie par e-mail les comptes rendus d'une période qui n'ont pas encore été remis (ou tous les comptes rendus en attente). */
export async function envoyerCrgLot(_: Retour, f: FormData): Promise<Retour> {
  const { organisation, role } = await contexte();
  if (!peutGerer(role) && !peutComptabiliser(role)) return { erreur: "Votre rôle ne permet pas cette action." };
  const debut = texte(f, "debut"), fin = texte(f, "fin");
  const supabase = await supabaseServeur();
  const items = await crgAEnvoyer(supabase, organisation.id, DATE.test(debut) && DATE.test(fin) ? debut : undefined, DATE.test(debut) && DATE.test(fin) ? fin : undefined);
  const bilan = await remettreCrg(supabase, items);
  revalidatePath("/", "layout");
  return { info: recapitulatifLot(null, bilan, true) };
}
