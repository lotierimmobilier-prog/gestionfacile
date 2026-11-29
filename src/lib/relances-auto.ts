import "server-only";
import { createClient } from "@supabase/supabase-js";
import { adresseDe } from "@/components/logements";
import { courrielRelance } from "./courriel";
import { envoyerCourriel } from "./courriel-envoi";
import { fabriquerRelance } from "./documents";
import { NIVEAU_RECOMMANDE, type Relance } from "./relances";

export type BilanPassage = { relances: number; envoyees: number; aPoster: number; sansAdresse: number; echecs: number };

/**
 * Passage quotidien : pour chaque location en retard d'un compte qui a activé les relances automatiques,
 * enregistre la relance du jour puis l'envoie au locataire. La mise en demeure ne part pas par e-mail :
 * elle est préparée et le bailleur est prévenu qu'il doit la poster en recommandé.
 * Une location qui échoue n'arrête pas les autres ; rien n'est renvoyé deux fois (un niveau ne se relance qu'une fois).
 */
export async function passerRelancesAutomatiques(): Promise<BilanPassage> {
  const service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const bilan: BilanPassage = { relances: 0, envoyees: 0, aPoster: 0, sansAdresse: 0, echecs: 0 };
  const { data: aFaire, error } = await service.rpc("relances_auto_a_faire");
  if (error) throw new Error(`relances_auto_a_faire : ${error.code}`);

  for (const { bail_id: bailId, organisation_id: org } of (aFaire ?? []) as { bail_id: string; organisation_id: string }[]) {
    try {
      const { data: id, error: e1 } = await service.rpc("enregistrer_relance_auto", { p_bail: bailId });
      if (e1) { bilan.echecs += 1; console.error("relance automatique", e1.code); continue; }
      bilan.relances += 1;
      const [{ data: relance }, { data: bail }, { data: organisation }, { data: marqueLue }, { data: proprietaire }, { data: abonnement }] = await Promise.all([
        service.from("relances").select("*").eq("id", id).single(),
        service.from("baux").select("lots(designation, adresse, code_postal, ville), bail_parties(locataires(prenom, nom, email))").eq("id", bailId).single(),
        service.from("organisations").select("nom, adresse, code_postal, ville").eq("id", org).single(),
        service.from("organisation_marque").select("raison_sociale, adresse, code_postal, ville, couleur, logo_type, logo_base64, email_contact, signature_type, signature_base64, tampon_type, tampon_base64").eq("organisation_id", org).maybeSingle(),
        service.from("organisation_membres").select("user_id").eq("organisation_id", org).eq("role", "proprietaire").limit(1).maybeSingle(),
        service.from("abonnements").select("plan_code").eq("organisation_id", org).maybeSingle(),
      ]);
      // Offre gratuite : ni logo, ni couleur, ni mentions d'agence.
      const marque = abonnement?.plan_code === "gratuit" ? null : marqueLue;
      const r = relance as Relance;
      const lot = (bail as unknown as { lots: { designation: string; adresse: string | null; code_postal: string | null; ville: string | null } }).lots;
      const locataires = (bail as unknown as { bail_parties: { locataires: { prenom: string; nom: string; email: string | null } }[] }).bail_parties.map((p) => p.locataires);
      const bailleur = { nom: marque?.raison_sociale || organisation!.nom, adresse: adresseDe(marque?.adresse ? marque : organisation!) };
      const logement = adresseDe(lot) || lot.designation;
      const nom = locataires.map((l) => [l.prenom, l.nom].filter(Boolean).join(" ")).join(" et ") || "Locataire";
      const lettre = await fabriquerRelance({ bailleur, locataire: nom, logement, relance: r, marque });
      const courrielBailleur = marque?.email_contact || (proprietaire ? (await service.auth.admin.getUserById(proprietaire.user_id)).data.user?.email : null) || null;
      const piece = { nom: lettre.nomFichier, contenu: lettre.pdf };

      if (r.niveau === NIVEAU_RECOMMANDE) {
        // La mise en demeure se poste : le bailleur la reçoit, prête à imprimer.
        bilan.aPoster += 1;
        if (courrielBailleur) {
          await envoyerCourriel({ a: courrielBailleur, bailleur: bailleur.nom, piece, objet: `À poster en recommandé : mise en demeure de ${nom}`,
            texte: `Bonjour,\n\nLe loyer de ${nom} (${logement}) est impayé depuis ${r.jours_retard} jours. La mise en demeure est prête, en pièce jointe.\n\nImprimez-la, signez-la et postez-la en lettre recommandée avec avis de réception, puis notez la date de dépôt sur la fiche de la location.` });
        }
        continue;
      }
      const a = locataires.find((l) => l.email)?.email?.trim().toLowerCase();
      if (!a) { bilan.sansAdresse += 1; continue; }
      const message = courrielRelance({ bailleur: bailleur.nom, logement, titre: lettre.titre, resteCents: r.reste_cents });
      const envoi = await envoyerCourriel({ ...message, a, bailleur: bailleur.nom, repondreA: courrielBailleur, piece });
      if (envoi.nonConfigure) { bilan.echecs += 1; continue; }
      await service.from("envois_emails").insert({ organisation_id: org, bail_id: bailId, nature: "relance", reference_id: r.id, destinataire: a, objet: message.objet.slice(0, 200), statut: envoi.reussi ? "envoye" : "echec", created_by: null });
      if (envoi.reussi) bilan.envoyees += 1; else bilan.echecs += 1;
    } catch (erreur) {
      bilan.echecs += 1;
      console.error("relance automatique", (erreur as Error).message);
    }
  }
  return bilan;
}
