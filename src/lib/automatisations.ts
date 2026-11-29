import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adresseDe } from "@/components/logements";
import { courrielRetards, courrielRevision, courrielRevisionsAppliquees } from "./courriel";
import { envoyerCourriel } from "./courriel-envoi";
import { fabriquerLettreRevision } from "./documents";
import { lireOrg, type Org } from "./envois-auto";
import { proposer, type CandidatBail } from "./releve";
import type { Revision } from "./revision";

// Les automatisations de nuit qui travaillent « au nom » du titulaire d'un compte, avec la clé de service. Chaque fonction est indépendante :
// si l'une échoue, le passage quotidien continue. Les écritures passent par les fonctions de la base, qui refont leurs propres contrôles.

type Lot = { designation: string; adresse: string | null; code_postal: string | null; ville: string | null };
type BailLu = { id: string; loyer_cents: number; charges_cents: number; lots: Lot; bail_parties: { locataires: { prenom: string; nom: string; email: string | null } }[] };
const SELECTION_BAIL = "id, loyer_cents, charges_cents, lots(designation, adresse, code_postal, ville), bail_parties(locataires(prenom, nom, email))";
const nomsDe = (b: BailLu) => b.bail_parties.map((p) => [p.locataires.prenom, p.locataires.nom].filter(Boolean).join(" ")).join(" et ") || "Locataire";
const logementDe = (b: BailLu) => adresseDe(b.lots) || b.lots.designation;

async function titulaire(service: SupabaseClient, orgId: string): Promise<string | null> {
  const { data: prop } = await service.from("organisation_membres").select("user_id").eq("organisation_id", orgId).eq("role", "proprietaire").limit(1).maybeSingle();
  return prop ? (await service.auth.admin.getUserById(prop.user_id as string)).data.user?.email?.trim().toLowerCase() ?? null : null;
}

const parCompte = <T extends { organisation_id: string }>(lignes: T[]) => {
  const m = new Map<string, T[]>();
  for (const l of lignes) m.set(l.organisation_id, [...(m.get(l.organisation_id) ?? []), l]);
  return m;
};

export type BilanRetards = { comptes: number; retards: number; echecs: number; nonConfigure: boolean };

/** Prévient le titulaire, une fois par échéance, qu'un loyer est en retard : un seul message par compte et par nuit. */
export async function annoncerRetards(service: SupabaseClient): Promise<BilanRetards> {
  const bilan: BilanRetards = { comptes: 0, retards: 0, echecs: 0, nonConfigure: false };
  const { data, error } = await service.rpc("retards_a_annoncer");
  if (error) throw new Error(`retards_a_annoncer : ${error.code}`);
  for (const [orgId, retards] of parCompte((data ?? []) as { echeance_id: string; organisation_id: string; bail_id: string; reste_cents: number; date_echeance: string }[])) {
    try {
      const a = await titulaire(service, orgId);
      if (!a) continue;
      const { data: baux } = await service.from("baux").select(SELECTION_BAIL).in("id", [...new Set(retards.map((r) => r.bail_id))]);
      const parBail = new Map(((baux ?? []) as unknown as BailLu[]).map((b) => [b.id, b]));
      const m = courrielRetards({ lignes: retards.map((r) => { const b = parBail.get(r.bail_id); return { locataire: b ? nomsDe(b) : "Locataire", logement: b ? logementDe(b) : "", resteCents: r.reste_cents, dateEcheance: r.date_echeance }; }) });
      const envoi = await envoyerCourriel({ ...m, a, bailleur: "Quittancio" });
      if (envoi.nonConfigure) { bilan.nonConfigure = true; return bilan; }
      if (!envoi.reussi) { bilan.echecs++; continue; }
      await service.rpc("marquer_retards_annonces", { p_ids: retards.map((r) => r.echeance_id) });
      bilan.comptes++; bilan.retards += retards.length;
    } catch (e) { bilan.echecs++; console.error("alerte de retard", (e as Error).message); }
  }
  return bilan;
}

export type BilanRapprochement = { rapprochees: number; laissees: number };

/**
 * Rapprochement automatique (option, désactivée par défaut). Seules les entrées SÛRES sont traitées : le nom du locataire figure dans le libellé
 * ET la somme est exactement le loyer ou le solde dû d'une seule location. La base refuse en plus tout doute (paiement semblable, même somme
 * dans un autre relevé). Le reste attend le clic du bailleur, comme avant.
 */
export async function rapprocherAutomatiquement(service: SupabaseClient): Promise<BilanRapprochement> {
  const bilan: BilanRapprochement = { rapprochees: 0, laissees: 0 };
  const { data, error } = await service.rpc("rapprochements_auto_a_faire");
  if (error) throw new Error(`rapprochements_auto_a_faire : ${error.code}`);
  for (const [orgId, lignes] of parCompte((data ?? []) as { ligne_id: string; organisation_id: string; date_operation: string; libelle: string; montant_cents: number }[])) {
    const [{ data: baux }, { data: soldes }] = await Promise.all([
      service.from("baux").select(SELECTION_BAIL).eq("organisation_id", orgId).eq("statut", "actif").eq("est_demo", false),
      service.from("baux_soldes").select("bail_id, solde_cents").eq("organisation_id", orgId),
    ]);
    const solde = new Map((soldes ?? []).map((s) => [s.bail_id as string, Number(s.solde_cents)]));
    const candidats: CandidatBail[] = ((baux ?? []) as unknown as BailLu[]).map((b) => ({ bailId: b.id, designation: b.lots.designation, locataires: nomsDe(b), mensualiteCents: b.loyer_cents + b.charges_cents, soldeCents: solde.get(b.id) ?? 0 }));
    for (const l of lignes) {
      try {
        const p = proposer({ date: l.date_operation, libelle: l.libelle, montantCents: l.montant_cents }, candidats);
        if (!p || p.sur !== "nom et montant") { bilan.laissees++; continue; }
        const { data: id, error: e } = await service.rpc("rapprocher_ligne_auto", { p_ligne: l.ligne_id, p_bail: p.bailId });
        if (e) throw new Error(e.code);
        if (id) bilan.rapprochees++; else bilan.laissees++;
      } catch (e) { bilan.laissees++; console.error("rapprochement automatique", (e as Error).message); }
    }
  }
  return bilan;
}

export type BilanRevisions = { appliquees: number; lettres: number; echecs: number; nonConfigure: boolean };

/**
 * Révision automatique (option, offres Plus et Pro, désactivée par défaut) : applique les révisions prêtes (indice publié, clause au bail, pas de gel),
 * prévient le titulaire, puis envoie la lettre de révision à chaque locataire qui a une adresse. Une révision impossible reste à faire à la main.
 */
export async function reviserAutomatiquement(service: SupabaseClient): Promise<BilanRevisions> {
  const bilan: BilanRevisions = { appliquees: 0, lettres: 0, echecs: 0, nonConfigure: false };
  const { data, error } = await service.rpc("revisions_auto_a_faire");
  if (error) throw new Error(`revisions_auto_a_faire : ${error.code}`);
  const nouvelles = new Map<string, { bail_id: string; revision_id: string }[]>();
  for (const l of (data ?? []) as { bail_id: string; organisation_id: string }[]) {
    try {
      const { data: id, error: e } = await service.rpc("appliquer_revision_auto", { p_bail: l.bail_id });
      if (e) throw new Error(e.code);
      if (id) { bilan.appliquees++; nouvelles.set(l.organisation_id, [...(nouvelles.get(l.organisation_id) ?? []), { bail_id: l.bail_id, revision_id: id as string }]); }
    } catch (e) { bilan.echecs++; console.error("révision automatique", (e as Error).message); }
  }
  // Message au titulaire : ce qui vient de changer.
  for (const [orgId, revs] of nouvelles) {
    try {
      const a = await titulaire(service, orgId);
      if (!a) continue;
      const { data: baux } = await service.from("baux").select(SELECTION_BAIL).in("id", revs.map((r) => r.bail_id));
      const { data: lignes } = await service.from("revisions").select("id, bail_id, ancien_loyer_cents, nouveau_loyer_cents").in("id", revs.map((r) => r.revision_id));
      const parBail = new Map(((baux ?? []) as unknown as BailLu[]).map((b) => [b.id, b]));
      const m = courrielRevisionsAppliquees({ lignes: (lignes ?? []).map((r) => { const b = parBail.get(r.bail_id as string); return { locataire: b ? nomsDe(b) : "Locataire", logement: b ? logementDe(b) : "", ancienCents: r.ancien_loyer_cents as number, nouveauCents: r.nouveau_loyer_cents as number }; }) });
      const envoi = await envoyerCourriel({ ...m, a, bailleur: "Quittancio" });
      if (envoi.nonConfigure) bilan.nonConfigure = true;
    } catch (e) { console.error("révisions appliquées, message", (e as Error).message); }
  }
  // Lettres aux locataires (aussi les relances d'envois qui avaient échoué : sept jours de fenêtre, trois essais).
  const { data: aEnvoyer, error: e2 } = await service.rpc("revisions_a_envoyer");
  if (e2) throw new Error(`revisions_a_envoyer : ${e2.code}`);
  const orgs = new Map<string, Org>();
  for (const l of (aEnvoyer ?? []) as { revision_id: string; bail_id: string; organisation_id: string }[]) {
    try {
      if (!orgs.has(l.organisation_id)) orgs.set(l.organisation_id, await lireOrg(service, l.organisation_id));
      const org = orgs.get(l.organisation_id)!;
      const [{ data: b }, { data: r }] = await Promise.all([service.from("baux").select(SELECTION_BAIL).eq("id", l.bail_id).single(), service.from("revisions").select("*").eq("id", l.revision_id).single()]);
      const bail = b as unknown as BailLu;
      const lettre = await fabriquerLettreRevision({ bailleur: org.bailleur, locataire: nomsDe(bail), logement: logementDe(bail), chargesCents: bail.charges_cents, revision: r as unknown as Revision, marque: org.marque });
      const m = courrielRevision({ bailleur: org.bailleur.nom, logement: logementDe(bail) });
      for (const dest of bail.bail_parties.map((p) => p.locataires).filter((x) => x.email?.trim())) {
        const a = dest.email!.trim().toLowerCase();
        const envoi = await envoyerCourriel({ ...m, a, bailleur: org.bailleur.nom, repondreA: org.repondreA, piece: { nom: lettre.nomFichier, contenu: lettre.pdf } });
        if (envoi.nonConfigure) { bilan.nonConfigure = true; return bilan; }
        await service.from("envois_emails").insert({ organisation_id: l.organisation_id, bail_id: l.bail_id, nature: "revision", reference_id: l.revision_id, destinataire: a, objet: m.objet, statut: envoi.reussi ? "envoye" : "echec", created_by: null });
        if (envoi.reussi) bilan.lettres++; else bilan.echecs++;
      }
    } catch (e) { bilan.echecs++; console.error("lettre de révision", (e as Error).message); }
  }
  return bilan;
}
