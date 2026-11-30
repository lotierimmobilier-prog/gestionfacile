"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Retour } from "./actions-compte";
import { synchroniserConnexion, type Connexion } from "./banque-synchro";
import { lireErreur } from "./erreurs";
import { adresseIpVisiteur, echeanceConsentement, entetesPsu, formeDeLaCle, typeUtilisateur } from "./open-banking";
import { demarrerAutorisation, listerBanques, synchroProposee } from "./open-banking-api";
import { URL_SITE } from "./produit";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";
import { clientService } from "./supabase/service";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

/** Démarre le consentement auprès de la banque choisie, puis y envoie le bailleur. */
export async function demarrerConnexionBancaire(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  // Avant l'ouverture au public (restriction de l'agrégateur), seule l'administration de la plateforme peut relier une banque.
  const { data: administre } = await (await supabaseServeur()).rpc("est_admin_plateforme");
  if (!synchroProposee(Boolean(administre))) return { erreur: "La connexion directe à votre banque arrive bientôt. En attendant, vous pouvez importer un relevé." };
  const nom = texte(f, "banque");
  if (!nom) return { erreur: "Choisissez votre banque." };
  let adresse: string;
  try {
    // Le nom est vérifié dans la liste des banques de l'agrégateur : on n'envoie jamais ce que le navigateur invente.
    const banque = (await listerBanques("FR")).find((b) => b.nom === nom);
    if (!banque) return { erreur: "Cette banque n'est pas proposée. Choisissez-en une dans la liste." };
    const etat = randomBytes(24).toString("base64url"), jusquAu = echeanceConsentement(new Date(), banque.consentementMaxS);
    const supabase = await supabaseServeur();
    const { error } = await supabase.rpc("demarrer_connexion_bancaire", { p_org: c.organisation.id, p_banque: banque.nom, p_pays: banque.pays, p_jeton: etat, p_valide_jusqu: jusquAu.toISOString() });
    if (error) return { erreur: lireErreur(error).message };
    adresse = await demarrerAutorisation({ banque: banque.nom, pays: banque.pays, psuType: typeUtilisateur(banque.psuTypes, c.organisation.type === "agence"), etat, urlRetour: `${URL_SITE}/api/banque/retour`, jusquAu });
  } catch (e) {
    console.error("connexion bancaire", (e as Error).message);
    if (/DECODER/.test((e as Error).message)) console.error("forme de la clé privée reçue", JSON.stringify(formeDeLaCle(process.env.ENABLE_BANKING_CLE_PRIVEE)));
    return { erreur: "Votre banque n'a pas pu être contactée. Réessayez dans un instant, ou importez un relevé." };
  }
  redirect(adresse);
}

/** Lit tout de suite les nouvelles entrées d'argent, sans attendre le passage de la nuit. */
export async function synchroniserMaintenant(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const { data: peut } = await supabase.rpc("peut_gerer_org", { p_org: c.organisation.id });
  if (!peut) return { erreur: "Votre rôle ne permet pas cette action." };
  const service = clientService();
  // Les connexions du compte seulement : le serveur ne synchronise jamais celle d'un autre.
  const { data } = await service.rpc("connexions_a_synchroniser", { p_org: c.organisation.id });
  const connexion = ((data ?? []) as Connexion[]).find((x) => x.id === texte(f, "connexion"));
  if (!connexion) return { erreur: "Cette connexion n'est plus active. Reconnectez votre banque." };
  // Lecture déclenchée par l'utilisateur : on transmet SES en-têtes, ce qui évite la limite de lectures « en arrière-plan ».
  const h = await headers();
  const banque = (await listerBanques("FR").catch(() => [])).find((b) => b.nom === connexion.banque);
  const psu = entetesPsu(banque?.psuRequis ?? [], { ip: adresseIpVisiteur(h), userAgent: h.get("user-agent") ?? undefined, accept: h.get("accept") ?? undefined, acceptEncoding: h.get("accept-encoding") ?? undefined, acceptLanguage: h.get("accept-language") ?? undefined });
  const b = await synchroniserConnexion(service, connexion, { psu });
  revalidatePath("/", "layout");
  if (b.erreur) return { erreur: b.erreur };
  return { info: b.importees ? `${b.importees} nouvelle${b.importees > 1 ? "s" : ""} entrée${b.importees > 1 ? "s" : ""} d'argent à rapprocher.` : "Aucune nouvelle entrée d'argent depuis la dernière lecture." };
}

export async function deconnecterBanque(f: FormData) {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("deconnecter_banque", { p_connexion: texte(f, "connexion") });
  if (error) console.error("deconnecter_banque", error.code);
  revalidatePath("/", "layout");
}
