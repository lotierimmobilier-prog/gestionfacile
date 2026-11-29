import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adresseDe } from "@/components/logements";
import { dechiffrer } from "./chiffrement";
import { courrielAvis, courrielQuittance, type Paiement } from "./courriel";
import { envoyerCourriel } from "./courriel-envoi";
import { aujourdhuiParis } from "./dates";
import { preparerNotification } from "./notification-document";
import { composerQuittance } from "./quittance";
import { quittanceEnPdf } from "./quittance-pdf";

type Org = { bailleur: { nom: string; adresse: string }; marque: { couleur: string | null; logo_type: string | null; logo_base64: string | null }; repondreA: string | null; paiement: Paiement };

/** Ce qui sert à tous les envois d'un compte : nom du bailleur, couleur, adresse de réponse, compte où payer. */
async function lireOrg(service: SupabaseClient, id: string): Promise<Org> {
  const [{ data: o }, { data: m }, { data: p }, { data: prop }] = await Promise.all([
    service.from("organisations").select("nom, adresse, code_postal, ville").eq("id", id).single(),
    service.from("organisation_marque").select("raison_sociale, adresse, code_postal, ville, couleur, logo_type, logo_base64, email_contact").eq("organisation_id", id).maybeSingle(),
    service.from("coordonnees_paiement").select("titulaire, iban_chiffre").eq("organisation_id", id).maybeSingle(),
    service.from("organisation_membres").select("user_id").eq("organisation_id", id).eq("role", "proprietaire").limit(1).maybeSingle(),
  ]);
  let paiement: Paiement = null;
  // Un IBAN illisible (clé changée) n'empêche pas l'envoi : l'avis part sans coordonnées plutôt que de ne pas partir.
  if (p) { try { paiement = { titulaire: p.titulaire as string, iban: dechiffrer(p.iban_chiffre as string) }; } catch { paiement = null; } }
  const proprietaire = prop ? (await service.auth.admin.getUserById(prop.user_id as string)).data.user?.email ?? null : null;
  return {
    bailleur: { nom: (m?.raison_sociale as string) || (o!.nom as string), adresse: adresseDe(m?.adresse ? (m as { adresse: string; code_postal: string | null; ville: string | null }) : (o as { adresse: string | null; code_postal: string | null; ville: string | null })) },
    marque: { couleur: (m?.couleur as string | null) ?? null, logo_type: (m?.logo_type as string | null) ?? null, logo_base64: (m?.logo_base64 as string | null) ?? null }, repondreA: (m?.email_contact as string) || proprietaire, paiement,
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
        service.from("baux").select("mode_charges, lots(designation, adresse, code_postal, ville), bail_parties(locataires(prenom, nom, email))").eq("id", l.bail_id).single(),
      ]);
      const lot = (b as unknown as { lots: { designation: string; adresse: string | null; code_postal: string | null; ville: string | null } }).lots;
      const locataires = (b as unknown as { bail_parties: { locataires: { prenom: string; nom: string; email: string | null } }[] }).bail_parties.map((p) => p.locataires);
      const a = locataires.find((x) => x.email?.trim())?.email?.trim().toLowerCase();
      if (!a) continue;
      const logement = adresseDe(lot) || lot.designation;
      const nom = locataires.map((x) => [x.prenom, x.nom].filter(Boolean).join(" ")).join(" et ") || "Locataire";

      let envoi;
      let objet: string;
      if (l.nature === "avis") {
        const m = courrielAvis({ bailleur: org.bailleur.nom, logement, periodeDebut: e!.periode_debut, periodeFin: e!.periode_fin, dateEcheance: e!.date_echeance, loyerCents: e!.loyer_cents, chargesCents: e!.charges_cents, resteCents: e!.reste_cents, paiement: org.paiement });
        objet = m.objet;
        envoi = await envoyerCourriel({ ...m, a, bailleur: org.bailleur.nom, repondreA: org.repondreA });
      } else {
        const q = composerQuittance({ bailleur: org.bailleur, locataire: nom, logement, periodeDebut: e!.periode_debut, periodeFin: e!.periode_fin, loyerCents: e!.loyer_cents, chargesCents: e!.charges_cents,
          payeCents: e!.paye_cents, statut: e!.statut, modeCharges: (b as unknown as { mode_charges: "provision" | "forfait" }).mode_charges, faitLe: aujourdhuiParis() });
        const pdf = await quittanceEnPdf(q, org.bailleur, nom, logement, org.marque);
        const m = courrielQuittance({ bailleur: org.bailleur.nom, logement, periodeDebut: e!.periode_debut, periodeFin: e!.periode_fin, quittance: true });
        objet = m.objet;
        envoi = await envoyerCourriel({ ...m, a, bailleur: org.bailleur.nom, repondreA: org.repondreA, piece: { nom: q.nomFichier, contenu: pdf } });
      }
      if (envoi.nonConfigure) { bilan.nonConfigure = true; return bilan; }
      await service.from("envois_emails").insert({ organisation_id: l.organisation_id, bail_id: l.bail_id, nature: l.nature, reference_id: l.echeance_id, destinataire: a, objet: objet.slice(0, 200), statut: envoi.reussi ? "envoye" : "echec", created_by: null });
      if (!envoi.reussi) bilan.echecs++; else if (l.nature === "avis") bilan.avis++; else bilan.quittances++;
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
