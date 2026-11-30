import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adresseDe } from "@/components/logements";
import { courrielAssurance, reglageSmtp } from "./courriel";
import { envoyerCourriel } from "./courriel-envoi";

export type BilanAssurance = { rappels: number; envoyes: number; echecs: number; horsService: boolean };

/**
 * Passage quotidien : demande l'attestation d'assurance aux locataires dont elle manque ou arrive à terme
 * (liste établie par la base : option du compte, offre, trois rappels au plus espacés de 14 jours).
 * Sans serveur d'envoi réglé, rien n'est tenté : aucune trace n'est écrite, le rappel partira dès qu'il le sera.
 */
export async function passerRappelsAssurance(service: SupabaseClient): Promise<BilanAssurance> {
  const bilan: BilanAssurance = { rappels: 0, envoyes: 0, echecs: 0, horsService: false };
  if (!reglageSmtp(process.env)) { bilan.horsService = true; return bilan; }
  const { data: aFaire, error } = await service.rpc("assurances_a_demander");
  if (error) throw new Error(`assurances_a_demander : ${error.code}`);

  for (const { bail_id: bailId, organisation_id: org } of (aFaire ?? []) as { bail_id: string; organisation_id: string }[]) {
    try {
      bilan.rappels += 1;
      const [{ data: bail }, { data: organisation }, { data: marqueLue }, { data: proprietaire }, { data: abonnement }] = await Promise.all([
        service.from("baux").select("assurance_fin, lots(designation, adresse, code_postal, ville), bail_parties(locataires(email))").eq("id", bailId).single(),
        service.from("organisations").select("nom").eq("id", org).single(),
        service.from("organisation_marque").select("raison_sociale, email_contact").eq("organisation_id", org).maybeSingle(),
        service.from("organisation_membres").select("user_id").eq("organisation_id", org).eq("role", "proprietaire").limit(1).maybeSingle(),
        service.from("abonnements").select("plan_code").eq("organisation_id", org).maybeSingle(),
      ]);
      const marque = abonnement?.plan_code === "gratuit" ? null : marqueLue;
      const b = bail as unknown as { assurance_fin: string | null; lots: { designation: string; adresse: string | null; code_postal: string | null; ville: string | null }; bail_parties: { locataires: { email: string | null } }[] };
      const a = b.bail_parties.map((p) => p.locataires.email?.trim().toLowerCase()).find(Boolean);
      if (!a) continue;
      const nomBailleur = marque?.raison_sociale || organisation!.nom;
      const courrielBailleur = marque?.email_contact || (proprietaire ? (await service.auth.admin.getUserById(proprietaire.user_id)).data.user?.email : null) || null;
      const message = courrielAssurance({ bailleur: nomBailleur, logement: adresseDe(b.lots) || b.lots.designation, finLe: b.assurance_fin });
      const envoi = await envoyerCourriel({ ...message, a, bailleur: nomBailleur, repondreA: courrielBailleur });
      if (envoi.nonConfigure) { bilan.echecs += 1; continue; }
      await service.from("envois_emails").insert({ organisation_id: org, bail_id: bailId, nature: "assurance", reference_id: bailId, destinataire: a, objet: message.objet.slice(0, 200), statut: envoi.reussi ? "envoye" : "echec", created_by: null });
      if (envoi.reussi) bilan.envoyes += 1; else bilan.echecs += 1;
    } catch (erreur) {
      bilan.echecs += 1;
      console.error("rappel d'assurance", (erreur as Error).message);
    }
  }
  return bilan;
}
