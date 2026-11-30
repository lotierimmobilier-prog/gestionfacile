"use server";

import { ouvreDroitAide } from "./aide-logement";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServeur } from "./supabase/serveur";
import { contexte } from "./session";
import { courrielEspace } from "./courriel";
import { envoyerCourriel } from "./courriel-envoi";
import { lireErreur } from "./erreurs";
import { lireLocation } from "./locations";
import { deposerDocument } from "./depot-document";
import { messageMontant, versCentimes } from "./saisie";
import { aujourdhuiParis } from "./dates";
import { lireMoisReprise, lireSoldeReprise } from "./reprise-historique";
import type { Retour } from "./actions-compte";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

export async function creerLocation(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  const lot = texte(f, "lot");
  if (!lot) return { erreur: "Choisissez le logement loué." };
  if (!texte(f, "nom")) return { erreur: "Indiquez le nom du locataire." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte(f, "date_debut"))) return { erreur: "Indiquez la date d'entrée du locataire." };
  const loyer = versCentimes(texte(f, "loyer"));
  const charges = texte(f, "charges") ? versCentimes(texte(f, "charges")) : 0;
  const depot = texte(f, "depot") ? versCentimes(texte(f, "depot")) : 0;
  if (loyer === null) return { erreur: messageMontant(texte(f, "loyer"), "Le loyer doit être un montant positif.", "Le loyer n'est pas un montant lisible. Exemple : 650 ou 650,50.") };
  if (charges === null) return { erreur: messageMontant(texte(f, "charges"), "Les charges doivent être un montant positif.", "Les charges ne sont pas un montant lisible.") };
  if (depot === null) return { erreur: messageMontant(texte(f, "depot"), "Le dépôt de garantie doit être un montant positif.", "Le dépôt de garantie n'est pas un montant lisible.") };
  const jour = Number.parseInt(texte(f, "jour_echeance") || "1", 10);
  if (!(jour >= 1 && jour <= 28)) return { erreur: "Le jour d'échéance est compris entre 1 et 28." };

  // Reprise d'un bail en cours : les loyers jusqu'au mois choisi ne sont pas appelés ; le solde dû à cette date devient une ligne « Solde de reprise ».
  let reprise: { jusqu_au: string; solde_cents: number } | undefined;
  if (f.get("reprise") === "on") {
    const mois = lireMoisReprise(texte(f, "reprise_mois"), aujourdhuiParis());
    if (!mois) return { erreur: "Indiquez le mois jusqu'auquel le locataire est à jour (pas un mois à venir)." };
    const solde = lireSoldeReprise(texte(f, "reprise_solde"));
    if ("erreur" in solde) return { erreur: solde.erreur };
    reprise = { jusqu_au: mois, solde_cents: solde.cents };
  }

  const supabase = await supabaseServeur();
  const { data: bail, error } = await supabase.rpc("creer_location", {
    p_org: organisation.id, p_lot: lot,
    p_locataire: { civilite: texte(f, "civilite") || null, prenom: texte(f, "prenom"), nom: texte(f, "nom"), email: texte(f, "email"), telephone: texte(f, "telephone") },
    p_bail: { type: texte(f, "type"), date_debut: texte(f, "date_debut"), loyer_cents: loyer, charges_cents: charges,
      mode_charges: texte(f, "mode_charges") || "provision", jour_echeance: jour, depot_garantie_cents: depot, ...(reprise ? { reprise } : {}) },
  });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  redirect(`/locations/${bail}`);
}

/** Encaisse un montant libre, ou le reste dû d'une échéance (« payé en totalité »). */
export async function encaisser(_: Retour, f: FormData): Promise<Retour> {
  const montant = versCentimes(texte(f, "montant"));
  if (montant === null || montant <= 0) return { erreur: messageMontant(texte(f, "montant"), "Le paiement doit être un montant positif.", "Indiquez le montant reçu. Exemple : 650 ou 650,50.") };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_paiement", {
    p_bail: texte(f, "bail"), p_montant_cents: montant, p_date: texte(f, "date") || aujourdhuiParis(),
    p_mode: texte(f, "mode") || "virement", p_payeur: texte(f, "payeur") || "locataire", p_note: texte(f, "note") || null,
    // Seul un versement mensuel de l'aide devient la prévision du mois suivant ; la case est cochée par défaut, et ne concerne que la CAF.
    p_aide_mensuelle: f.get("aide_mensuelle") === "on",
  });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Paiement enregistré." };
}

export async function annulerPaiement(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_paiement", { p_paiement: texte(f, "paiement"), p_motif: texte(f, "motif") || null });
  revalidatePath("/", "layout");
}

export async function terminerBail(_: Retour, f: FormData): Promise<Retour> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte(f, "date_fin"))) return { erreur: "Indiquez la date de sortie du locataire." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("terminer_bail", { p_bail: texte(f, "bail"), p_date_fin: texte(f, "date_fin") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "La date de sortie est enregistrée. Les loyers sont arrêtés à cette date." };
}

export async function appliquerRevision(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const trimestre = Number.parseInt(texte(f, "trimestre"), 10);
  const { error } = await supabase.rpc("appliquer_revision", { p_bail: texte(f, "bail"), p_trimestre: Number.isFinite(trimestre) ? trimestre : null });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Le loyer est révisé. Le nouveau montant s'applique aux prochains loyers." };
}

/** Applique d'un coup toutes les révisions possibles du compte ; celles qui sont bloquées restent à traiter une à une. */
export async function appliquerToutesLesRevisions(): Promise<Retour> {
  const { organisation } = await contexte();
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("revisions_a_faire").select("bail_id").eq("organisation_id", organisation.id);
  let faites = 0, bloquees = 0;
  for (const { bail_id } of data ?? []) {
    const { error } = await supabase.rpc("appliquer_revision", { p_bail: bail_id, p_trimestre: null });
    if (error) bloquees += 1; else faites += 1;
  }
  revalidatePath("/", "layout");
  if (faites === 0) return { erreur: "Aucune révision n'a pu être appliquée automatiquement. Ouvrez chaque location pour voir ce qui la bloque." };
  return { info: `${faites} révision${faites > 1 ? "s appliquées" : " appliquée"}${bloquees ? `, ${bloquees} à traiter une à une` : ""}.` };
}

export async function annulerRevision(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_revision", { p_revision: texte(f, "revision") });
  revalidatePath("/", "layout");
}

export async function appliquerRegularisation(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("appliquer_regularisation", { p_bail: texte(f, "bail"), p_debut: texte(f, "debut"), p_fin: texte(f, "fin") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  // Retour à la fiche sans la période dans l'adresse : l'aperçu n'a plus lieu d'être, l'historique montre le résultat.
  redirect(`/locations/${texte(f, "bail")}#charges`);
}

export async function annulerRegularisation(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_regularisation", { p_regularisation: texte(f, "regularisation") });
  revalidatePath("/", "layout");
}

export async function enregistrerRelance(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_relance", { p_bail: texte(f, "bail") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  redirect(`/locations/${texte(f, "bail")}#relances`);
}

export async function ouvrirDepart(_: Retour, f: FormData): Promise<Retour> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte(f, "date_sortie"))) return { erreur: "Indiquez la date de remise des clés." };
  if (!["oui", "non"].includes(texte(f, "edl_conforme"))) return { erreur: "Indiquez si l'état des lieux de sortie est conforme à celui d'entrée." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("ouvrir_depart", { p_bail: texte(f, "bail"), p_date_sortie: texte(f, "date_sortie"), p_edl_conforme: texte(f, "edl_conforme") === "oui" });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  redirect(`/locations/${texte(f, "bail")}#depart`);
}

/** Enregistre les retenues saisies (les lignes vides sont ignorées). */
export async function enregistrerRetenues(_: Retour, f: FormData): Promise<Retour> {
  const retenues: { libelle: string; montant_cents: number }[] = [];
  for (let i = 0; i < 4; i += 1) {
    const libelle = texte(f, `libelle_${i}`), montant = texte(f, `montant_${i}`);
    if (!libelle && !montant) continue;
    const centimes = versCentimes(montant);
    if (!libelle || centimes === null || centimes <= 0) return { erreur: "Chaque retenue a un libellé et un montant. Exemple : « Remplacement d'une vitre », 120." };
    retenues.push({ libelle, montant_cents: centimes });
  }
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_retenues", { p_depart: texte(f, "depart"), p_retenues: retenues });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Retenues enregistrées. Le décompte est mis à jour." };
}

export async function cloturerDepart(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("cloturer_depart", { p_depart: texte(f, "depart"), p_date: texte(f, "date") || aujourdhuiParis() });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  redirect(`/locations/${texte(f, "bail")}#depart`);
}

/** Crée le lien d'accès du locataire. Il n'est montré qu'ici, une fois : seule son empreinte est gardée. */
export async function creerAccesLocataire(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.rpc("creer_acces_locataire", { p_bail: texte(f, "bail") });
  if (error) return { erreur: lireErreur(error).message };
  const origine = (await headers()).get("origin") ?? "";
  const lien = `${origine}/espace/${data}`;
  revalidatePath("/", "layout");
  // Le lien n'existe en clair qu'à cet instant : l'e-mail est le moyen de le remettre au locataire sans que le bailleur le recopie.
  if (f.get("envoyer") === "on") {
    const c = await contexte();
    const location = await lireLocation(texte(f, "bail"));
    const a = location?.locataires.find((l) => l.email?.trim())?.email?.trim().toLowerCase();
    if (!a) return { info: `Lien à transmettre au locataire (il ne sera plus affiché) : ${lien}. Aucune adresse e-mail n'est enregistrée pour lui : ajoutez-la sur la fiche pour la prochaine fois.` };
    const bailleur = c.marque?.raison_sociale || c.organisation.nom;
    const message = courrielEspace({ bailleur, lien });
    const envoi = await envoyerCourriel({ ...message, a, bailleur, repondreA: c.marque?.email_contact || c.email });
    if (envoi.reussi) {
      await supabase.rpc("tracer_envoi", { p_bail: texte(f, "bail"), p_nature: "espace", p_reference: texte(f, "bail"), p_destinataire: a, p_objet: message.objet, p_reussi: true });
      return { info: `Lien envoyé à ${a}. Le voici, au cas où (il ne sera plus affiché) : ${lien}` };
    }
    return { info: `Le lien n'a pas pu être envoyé par e-mail${envoi.nonConfigure ? " (l'envoi d'e-mails n'est pas encore activé)" : ""}. À transmettre au locataire (il ne sera plus affiché) : ${lien}` };
  }
  return { info: `Lien à transmettre au locataire (il ne sera plus affiché) : ${lien}` };
}

export async function revoquerAccesLocataire(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("revoquer_acces_locataire", { p_bail: texte(f, "bail") });
  revalidatePath("/", "layout");
}

export async function enregistrerAdresseDepart(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_adresse_depart", { p_depart: texte(f, "depart"), p_adresse: texte(f, "adresse"), p_code_postal: texte(f, "code_postal"), p_ville: texte(f, "ville") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Adresse enregistrée. Le décompte de sortie partira à cette adresse." };
}

/** Mise en demeure postée : date de dépôt et numéro du recommandé. */
export async function noterRecommande(_: Retour, f: FormData): Promise<Retour> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte(f, "date"))) return { erreur: "Indiquez la date de dépôt à La Poste." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("noter_recommande", { p_relance: texte(f, "relance"), p_date: texte(f, "date"), p_numero: texte(f, "numero") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Recommandé noté." };
}

export async function reglerRelancesAuto(_: Retour, f: FormData): Promise<Retour> {
  const actif = f.get("actif") === "on";
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("regler_relances_auto", { p_org: texte(f, "org"), p_actif: actif });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: actif ? "Relances automatiques activées. Le premier passage aura lieu demain matin." : "Relances automatiques désactivées." };
}

/** Note la date de fin de l'attestation d'assurance reçue du locataire (vide : efface). */
export async function noterAssurance(_: Retour, f: FormData): Promise<Retour> {
  const fin = texte(f, "fin");
  if (fin && !/^\d{4}-\d{2}-\d{2}$/.test(fin)) return { erreur: "Indiquez la date de fin de validité de l'attestation. Exemple : 31/12/2027" };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("noter_assurance", { p_bail: texte(f, "bail"), p_fin: fin || null });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: fin ? "Attestation notée." : "Date effacée : l'attestation est de nouveau à demander." };
}

/** Option du compte : rappel annuel automatique de l'attestation d'assurance aux locataires. */
export async function reglerRappelAssurance(_: Retour, f: FormData): Promise<Retour> {
  const actif = f.get("actif") === "on";
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("regler_rappel_assurance", { p_org: texte(f, "org"), p_actif: actif });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: actif ? "Rappel d'assurance activé. Le premier passage aura lieu demain matin." : "Rappel d'assurance désactivé." };
}

/** Délais des quatre lettres de relance, propres au compte. Champ « retablir » : retour aux délais par défaut. */
export async function reglerDelaisRelances(_: Retour, f: FormData): Promise<Retour> {
  const supabase = await supabaseServeur();
  if (f.get("retablir") === "oui") {
    const { error } = await supabase.rpc("regler_delais_relances", { p_org: texte(f, "org"), p_delais: null });
    if (error) return { erreur: lireErreur(error).message };
    revalidatePath("/", "layout");
    return { info: "Délais par défaut rétablis." };
  }
  const delais = [1, 2, 3, 4].map((n) => { const v = texte(f, `jours_${n}`); return /^\d{1,3}$/.test(v) ? Number(v) : NaN; });
  if (delais.some((d) => Number.isNaN(d))) return { erreur: "Indiquez, pour chaque lettre, un nombre de jours entier. Exemple : 3" };
  const { error } = await supabase.rpc("regler_delais_relances", { p_org: texte(f, "org"), p_delais: delais });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Délais enregistrés. Ils valent pour les prochaines relances ; celles déjà faites ne changent pas." };
}

/** Corrige l'identité ou les coordonnées d'un locataire. Les règles d'accès de la base décident qui le peut. */
export async function modifierLocataire(_: Retour, f: FormData): Promise<Retour> {
  const nom = texte(f, "nom"), email = texte(f, "email").toLowerCase();
  if (!nom) return { erreur: "Le nom du locataire est obligatoire." };
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { erreur: "Cette adresse e-mail n'est pas valide. Exemple : camille.durand@exemple.fr" };
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.from("locataires").update({ civilite: texte(f, "civilite") || null, prenom: texte(f, "prenom"), nom, email: email || null, telephone: texte(f, "telephone") || null })
    .eq("id", texte(f, "locataire")).select("id");
  if (error) return { erreur: lireErreur(error).message };
  if (!data?.length) return { erreur: "Votre rôle ne permet pas cette action." };
  revalidatePath("/", "layout");
  return { info: "Locataire mis à jour." };
}

/** Supprime une location saisie par erreur (loyer ou date mal saisis) : refusé dès qu'un paiement existe. */
export async function supprimerLocation(_: Retour, f: FormData): Promise<Retour> {
  if (f.get("confirmer") !== "on") return { erreur: "Cochez la case pour confirmer la suppression." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("supprimer_bail", { p_bail: texte(f, "bail") });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  redirect("/locations");
}

/**
 * Aide au logement du bail : organisme et montant mensuel prévisionnel. Les saisies incomplètes ne sont jamais des erreurs, puisque le réglage s'enregistre
 * tout seul à chaque champ : un montant sans organisme vaut CAF ; sans montant, il n'y a pas d'aide.
 * Le versement mensuel de la CAF enregistré (case « Versement mensuel de l'aide » cochée) met ce montant à jour tout seul ; un versement de rattrapage ne le change pas.
 */
export async function reglerAideLogement(_: Retour, f: FormData): Promise<Retour> {
  const brut = texte(f, "montant");
  const cents = brut ? versCentimes(brut) : 0;
  if (cents === null) return { erreur: messageMontant(brut, "L'aide doit être un montant positif.", "Le montant de l'aide n'est pas lisible. Exemple : 250 ou 250,50.") };
  const organisme = texte(f, "organisme");
  const supabase = await supabaseServeur();
  if (cents > 0) {
    const { data: bail } = await supabase.from("baux").select("type").eq("id", texte(f, "bail")).maybeSingle();
    if (bail && !ouvreDroitAide(bail.type as string)) return { erreur: "L'aide au logement ne concerne que les baux d'habitation : elle n'existe pas pour un garage, un local commercial ou professionnel." };
  }
  const { error } = await supabase.rpc("regler_aide_logement", { p_bail: texte(f, "bail"), p_organisme: cents > 0 ? organisme || "caf" : null, p_cents: cents });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath(`/locations/${texte(f, "bail")}`);
  return { info: cents > 0 ? "Aide enregistrée : elle figurera sur l'appel de loyer." : "Aucune aide enregistrée." };
}

/** Préavis reçu du locataire : date, méthode de réception et courrier en PDF. La base calcule la fin du préavis et refuse une date future. */
export async function enregistrerPreavis(_: Retour, f: FormData): Promise<Retour> {
  const bail = texte(f, "bail");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte(f, "recu_le"))) return { erreur: "Indiquez la date de réception du préavis." };
  if (!["lrar", "commissaire", "main_propre"].includes(texte(f, "mode"))) return { erreur: "Choisissez comment le préavis a été reçu : un simple e-mail ne suffit pas." };
  const supabase = await supabaseServeur();
  let document: string | null = null;
  const fichier = f.get("fichier");
  if (fichier instanceof File && fichier.size > 0) {
    const depot = await deposerDocument(f, { bail }, "courrier");
    if (!depot.ok) return { erreur: depot.erreur };
    document = depot.id;
  }
  const { data, error } = await supabase.rpc("enregistrer_preavis", { p_bail: bail, p_recu_le: texte(f, "recu_le"), p_mode: texte(f, "mode"), p_reduit: f.get("reduit") === "on", p_document: document });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath(`/locations/${bail}`);
  return { info: `Préavis enregistré. Il se termine le ${String(data).split("-").reverse().join("/")}.` };
}

export async function retirerPreavis(f: FormData) {
  const bail = texte(f, "bail");
  await (await supabaseServeur()).rpc("retirer_preavis", { p_bail: bail });
  revalidatePath(`/locations/${bail}`);
}
