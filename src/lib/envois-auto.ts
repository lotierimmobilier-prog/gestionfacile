import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adresseDe } from "@/components/logements";
import { bailleurDuLot } from "./bailleur";
import type { Habillage } from "./logo-pdf";
import { dechiffrer } from "./chiffrement";
import { courrielAvis, courrielPaiementsRecus, courrielQuittance, type Paiement } from "./courriel";
import { envoyerCourriel } from "./courriel-envoi";
import { aujourdhuiParis } from "./dates";
import { preparerNotification } from "./notification-document";
import { montantsParLocataire, partsDuBail, repartirMontant } from "./colocation";
import { lirePartsAide } from "./part-aide";
import { composerQuittance } from "./quittance";
import { quittanceEnPdf } from "./quittance-pdf";

export type Org = { bailleur: { nom: string; adresse: string }; marque: NonNullable<Exclude<Habillage, string>>; repondreA: string | null; paiement: Paiement };

/** Ce qui sert à tous les envois d'un compte : nom du bailleur, couleur, adresse de réponse, compte où payer. */
export async function lireOrg(service: SupabaseClient, id: string, repondreAConnu?: string | null, coordonneesConnues?: { titulaire: string; iban_chiffre: string; banque: string | null } | null): Promise<Org> {
  const [{ data: o }, { data: marqueLue }, { data: p }, { data: prop }, { data: abonnement }] = await Promise.all([
    service.from("organisations").select("nom, adresse, code_postal, ville").eq("id", id).single(),
    service.from("organisation_marque").select("*").eq("organisation_id", id).maybeSingle(),
    coordonneesConnues !== undefined ? Promise.resolve({ data: coordonneesConnues }) : service.from("coordonnees_paiement").select("titulaire, iban_chiffre, banque").eq("organisation_id", id).maybeSingle(),
    service.from("organisation_membres").select("user_id").eq("organisation_id", id).eq("role", "proprietaire").limit(1).maybeSingle(),
    service.from("abonnements").select("plan_code").eq("organisation_id", id).maybeSingle(),
  ]);
  // Offre gratuite : ni logo, ni couleur, ni mentions d'agence sur les documents et les e-mails.
  const m = abonnement?.plan_code === "gratuit" ? null : marqueLue;
  let paiement: Paiement = null;
  // Un IBAN illisible (clé changée) n'empêche pas l'envoi : l'avis part sans coordonnées plutôt que de ne pas partir.
  if (p) { try { paiement = { titulaire: p.titulaire as string, iban: dechiffrer(p.iban_chiffre as string), banque: (p.banque as string | null) ?? null }; } catch { paiement = null; } }
  // Un envoi lancé à la main connaît déjà l'adresse de l'utilisateur : pas besoin de la clé de service pour la retrouver.
  const proprietaire = repondreAConnu !== undefined ? repondreAConnu : prop ? (await service.auth.admin.getUserById(prop.user_id as string)).data.user?.email ?? null : null;
  return {
    bailleur: { nom: (m?.raison_sociale as string) || (o!.nom as string), adresse: adresseDe(m?.adresse ? (m as { adresse: string; code_postal: string | null; ville: string | null }) : (o as { adresse: string | null; code_postal: string | null; ville: string | null })) },
    marque: m ? (m as Exclude<Habillage, string | null | undefined>) : { couleur: null, logo_type: null, logo_base64: null }, repondreA: (m?.email_contact as string) || proprietaire, paiement,
  };
}

export type BilanEnvois = { avis: number; quittances: number; echecs: number; nonConfigure: boolean };

/**
 * Passage de nuit : l'avis d'échéance quelques jours avant la date, et la quittance dès que le loyer est soldé, pour les
 * comptes qui l'ont demandé. Chaque envoi laisse une trace ; un envoi réussi ne revient jamais, un échec est retenté trois
 * fois au plus (la sélection est faite par la base). Si l'envoi d'e-mails n'est pas encore réglé sur le serveur, rien n'est
 * tracé : tout partira dès qu'il le sera.
 */
export async function envoyerAutomatiques(service: SupabaseClient): Promise<BilanEnvois> {
  const bilan: BilanEnvois = { avis: 0, quittances: 0, echecs: 0, nonConfigure: false };
  const { data, error } = await service.rpc("envois_auto_a_faire");
  if (error) throw new Error(`envois_auto_a_faire : ${error.code}`);
  const orgs = new Map<string, Org>();

  for (const l of (data ?? []) as { nature: "avis" | "quittance"; bail_id: string; organisation_id: string; echeance_id: string }[]) {
    try {
      if (!orgs.has(l.organisation_id)) orgs.set(l.organisation_id, await lireOrg(service, l.organisation_id));
      const org = orgs.get(l.organisation_id)!;
      const [{ data: e }, { data: b }] = await Promise.all([
        service.from("echeances_etat").select("*").eq("id", l.echeance_id).single(),
        service.from("baux").select("mode_charges, lot_id, lots(designation, adresse, code_postal, ville), bail_parties(quote_part_bp, locataires(id, prenom, nom, email))").eq("id", l.bail_id).single(),
      ]);
      const lot = (b as unknown as { lots: { designation: string; adresse: string | null; code_postal: string | null; ville: string | null } }).lots;
      const locataires = (b as unknown as { bail_parties: { quote_part_bp: number | null; locataires: { id: string; prenom: string; nom: string; email: string | null } }[] }).bail_parties
        .map((p) => ({ ...p.locataires, quote_part_bp: p.quote_part_bp }));
      // Chaque colocataire qui a une adresse reçoit son propre courriel ; sans adresse, personne n'est joint et on passe.
      const destinataires = locataires.filter((x) => x.email?.trim());
      if (destinataires.length === 0) continue;
      const logement = adresseDe(lot) || lot.designation;
      // Compte d'agence : le bailleur du document est le propriétaire du logement (mandant).
      const bailleur = await bailleurDuLot(service, (b as unknown as { lot_id: string }).lot_id, org.bailleur);
      const nomEnsemble = locataires.map((x) => [x.prenom, x.nom].filter(Boolean).join(" ")).join(" et ") || "Locataire";
      const parts = montantsParLocataire(e!.loyer_cents, e!.charges_cents, locataires);
      const modeCharges = (b as unknown as { mode_charges: "provision" | "forfait" }).mode_charges;
      // La part de la quittance versée par la CAF ou la MSA (seulement pour une quittance : l'avis n'en a pas besoin).
      const aide = l.nature === "avis" ? null : (await lirePartsAide(service, [l.bail_id])).get(l.echeance_id) ?? null;
      const repartition = partsDuBail(locataires);
      const aides = aide && repartition ? repartirMontant(aide.aideCents, repartition) : null;

      for (const dest of destinataires) {
        const a = dest.email!.trim().toLowerCase();
        const part = parts?.get(dest.id);
        // Avec une répartition, chacun voit sa part ; sans, le bail entier (colocation solidaire, ou un seul locataire : comportement d'origine).
        const loyerCents = part ? part.loyerCents : e!.loyer_cents, chargesCents = part ? part.chargesCents : e!.charges_cents;
        const resteCents = part ? Math.max(0, Math.round((e!.reste_cents * (loyerCents + chargesCents)) / Math.max(1, e!.loyer_cents + e!.charges_cents))) : e!.reste_cents;
        const nom = part ? [dest.prenom, dest.nom].filter(Boolean).join(" ") || "Locataire" : nomEnsemble;
        let envoi;
        let objet: string;
        if (l.nature === "avis") {
          const m = courrielAvis({ bailleur: bailleur.nom, logement, periodeDebut: e!.periode_debut, periodeFin: e!.periode_fin, dateEcheance: e!.date_echeance, loyerCents, chargesCents, resteCents, paiement: org.paiement });
          objet = m.objet;
          envoi = await envoyerCourriel({ ...m, a, bailleur: org.bailleur.nom, repondreA: org.repondreA });
        } else {
          const payeCents = part ? loyerCents + chargesCents : e!.paye_cents;
          const q = composerQuittance({ bailleur, locataire: nom, logement, periodeDebut: e!.periode_debut, periodeFin: e!.periode_fin, loyerCents, chargesCents,
            payeCents, statut: e!.statut, modeCharges, faitLe: aujourdhuiParis(),
            aideCents: aides ? (aides.get(dest.id) ?? 0) : (aide?.aideCents ?? 0), aideOrganisme: aide?.organisme ?? null });
          const pdf = await quittanceEnPdf(q, bailleur, nom, logement, org.marque);
          const m = courrielQuittance({ bailleur: bailleur.nom, logement, periodeDebut: e!.periode_debut, periodeFin: e!.periode_fin, quittance: true });
          objet = m.objet;
          envoi = await envoyerCourriel({ ...m, a, bailleur: org.bailleur.nom, repondreA: org.repondreA, piece: { nom: q.nomFichier, contenu: pdf } });
        }
        if (envoi.nonConfigure) { bilan.nonConfigure = true; return bilan; }
        await service.from("envois_emails").insert({ organisation_id: l.organisation_id, bail_id: l.bail_id, nature: l.nature, reference_id: l.echeance_id, destinataire: a, objet: objet.slice(0, 200), statut: envoi.reussi ? "envoye" : "echec", created_by: null });
        if (!envoi.reussi) bilan.echecs++; else if (l.nature === "avis") bilan.avis++; else bilan.quittances++;
      }
    } catch (e) {
      bilan.echecs++;
      console.error("envoi automatique", (e as Error).message);
    }
  }
  return bilan;
}

export type BilanAnnonces = { envoyes: number; echecs: number; nonConfigure: boolean };

/**
 * Passage de nuit : annonce au locataire les documents partagés avec lui qu'il ne connaît pas encore, c'est-à-dire ceux qu'une
 * liaison Signabail ou Constatio a partagés toute seule (un partage fait à la main est annoncé sur l'instant). Un envoi réussi
 * ne revient jamais, un échec est retenté trois fois au plus ; la sélection est faite par la base.
 */
export async function annoncerDocumentsPartages(service: SupabaseClient): Promise<BilanAnnonces> {
  const bilan: BilanAnnonces = { envoyes: 0, echecs: 0, nonConfigure: false };
  const { data, error } = await service.rpc("documents_a_notifier");
  if (error) throw new Error(`documents_a_notifier : ${error.code}`);
  const orgs = new Map<string, Org>();
  for (const l of (data ?? []) as { document_id: string; bail_id: string; organisation_id: string }[]) {
    try {
      if (!orgs.has(l.organisation_id)) orgs.set(l.organisation_id, await lireOrg(service, l.organisation_id));
      const org = orgs.get(l.organisation_id)!;
      const n = await preparerNotification(service, l.document_id, org.bailleur.nom);
      if (!n) continue;
      const envoi = await envoyerCourriel({ ...n.message, a: n.a, bailleur: org.bailleur.nom, repondreA: org.repondreA });
      if (envoi.nonConfigure) { bilan.nonConfigure = true; return bilan; }
      await service.from("envois_emails").insert({ organisation_id: l.organisation_id, bail_id: l.bail_id, nature: "document", reference_id: l.document_id, destinataire: n.a, objet: n.message.objet.slice(0, 200), statut: envoi.reussi ? "envoye" : "echec", created_by: null });
      if (envoi.reussi) bilan.envoyes++; else bilan.echecs++;
    } catch (e) {
      bilan.echecs++;
      console.error("annonce de document", (e as Error).message);
    }
  }
  return bilan;
}

export type BilanPaiements = { comptes: number; paiements: number; echecs: number; nonConfigure: boolean };

/**
 * Passage de nuit : prévient le bailleur (le titulaire du compte) des paiements enregistrés depuis le dernier passage, en un
 * seul message par compte. Un paiement n'est marqué annoncé qu'une fois le message parti : en cas d'échec, il sera annoncé la nuit suivante.
 */
export async function annoncerPaiements(service: SupabaseClient): Promise<BilanPaiements> {
  const bilan: BilanPaiements = { comptes: 0, paiements: 0, echecs: 0, nonConfigure: false };
  const { data, error } = await service.rpc("paiements_a_annoncer");
  if (error) throw new Error(`paiements_a_annoncer : ${error.code}`);
  const parCompte = new Map<string, { paiement_id: string; bail_id: string; montant_cents: number; date_paiement: string; objet: string }[]>();
  for (const l of (data ?? []) as { paiement_id: string; organisation_id: string; bail_id: string; montant_cents: number; date_paiement: string; objet: string }[]) {
    parCompte.set(l.organisation_id, [...(parCompte.get(l.organisation_id) ?? []), l]);
  }
  for (const [orgId, paiements] of parCompte) {
    try {
      const { data: prop } = await service.from("organisation_membres").select("user_id").eq("organisation_id", orgId).eq("role", "proprietaire").limit(1).maybeSingle();
      const a = prop ? (await service.auth.admin.getUserById(prop.user_id as string)).data.user?.email?.trim().toLowerCase() : null;
      if (!a) continue;
      const { data: baux } = await service.from("baux").select("id, lots(designation, adresse, code_postal, ville), bail_parties(locataires(prenom, nom))").in("id", [...new Set(paiements.map((p) => p.bail_id))]);
      const parBail = new Map((baux ?? []).map((b) => {
        const lot = (b as unknown as { lots: { designation: string; adresse: string | null; code_postal: string | null; ville: string | null } }).lots;
        const loc = (b as unknown as { bail_parties: { locataires: { prenom: string; nom: string } }[] }).bail_parties.map((p) => [p.locataires.prenom, p.locataires.nom].filter(Boolean).join(" ")).join(" et ") || "Locataire";
        return [b.id as string, { locataire: loc, logement: adresseDe(lot) || lot.designation }];
      }));
      const m = courrielPaiementsRecus({ lignes: paiements.map((p) => ({ ...(parBail.get(p.bail_id) ?? { locataire: "Locataire", logement: "" }), montantCents: p.montant_cents, date: p.date_paiement, depot: p.objet === "depot_garantie" })) });
      const envoi = await envoyerCourriel({ ...m, a, bailleur: "Quittancio" });
      if (envoi.nonConfigure) { bilan.nonConfigure = true; return bilan; }
      if (!envoi.reussi) { bilan.echecs++; continue; }
      await service.rpc("marquer_paiements_annonces", { p_ids: paiements.map((p) => p.paiement_id) });
      bilan.comptes++; bilan.paiements += paiements.length;
    } catch (e) {
      bilan.echecs++;
      console.error("alerte de paiement", (e as Error).message);
    }
  }
  return bilan;
}
