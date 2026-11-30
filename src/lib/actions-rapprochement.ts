"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Retour } from "./actions-compte";
import { lireErreur } from "./erreurs";
import { lireCandidats, type LigneEnBase } from "./rapprochement";
import { ErreurReleve, lireReleve, proposer } from "./releve";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

/** Lit le relevé déposé et en garde les entrées d'argent. Le fichier lui-même n'est pas conservé. */
export async function importerReleve(_: Retour, f: FormData): Promise<Retour> {
  const fichier = f.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) return { erreur: "Choisissez le relevé téléchargé sur le site de votre banque." };
  const { organisation } = await contexte();
  let lecture;
  try { lecture = lireReleve(new Uint8Array(await fichier.arrayBuffer())); }
  catch (e) {
    if (e instanceof ErreurReleve) return { erreur: e.message };
    return { erreur: "Ce fichier n'a pas pu être lu. Téléchargez le relevé au format CSV, OFX ou CAMT.053." };
  }
  if (lecture.lignes.length === 0) return { erreur: `Ce relevé ne contient aucune entrée d'argent lisible.${lecture.ignorees ? ` ${lecture.ignorees} ligne${lecture.ignorees > 1 ? "s n'ont" : " n'a"} pas pu être lue${lecture.ignorees > 1 ? "s" : ""} (montant ou date illisible).` : ""} Vérifiez que vous avez bien téléchargé les opérations, et pas seulement le solde.` };
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.rpc("importer_releve", {
    p_org: organisation.id, p_nom: fichier.name, p_format: lecture.format,
    p_lignes: lecture.lignes.map((l) => ({ date: l.date, libelle: l.libelle, montant_cents: l.montantCents })),
  });
  if (error) return { erreur: lireErreur(error).message };
  const { importees, doublons } = data as { importees: number; doublons: number };
  revalidatePath("/", "layout");
  // Une ligne dont la date ou le montant ne se lit pas n'est jamais devinée : on le dit, pour que rien ne manque en silence.
  const illisibles = lecture.ignorees ? ` ${lecture.ignorees} ligne${lecture.ignorees > 1 ? "s" : ""} du fichier n'${lecture.ignorees > 1 ? "ont" : "a"} pas pu être lue${lecture.ignorees > 1 ? "s" : ""} (totaux, soldes ou montant illisible) : vérifiez qu'il n'en manque pas.` : "";
  if (importees === 0) return { info: `Toutes les entrées de ce relevé étaient déjà importées : rien n'a été ajouté.${illisibles}` };
  return { info: `${importees} entrée${importees > 1 ? "s" : ""} d'argent importée${importees > 1 ? "s" : ""}${doublons ? `, ${doublons} déjà connue${doublons > 1 ? "s" : ""}` : ""}. Rapprochez-les ci-dessous.${illisibles}` };
}

export async function rapprocherLigne(_: Retour, f: FormData): Promise<Retour> {
  if (!texte(f, "bail")) return { erreur: "Choisissez la location qui a reçu ce paiement." };
  const supabase = await supabaseServeur();
  // « Payé par » : le locataire par défaut. La case « Versement mensuel de l'aide » n'existe que pour la CAF et la MSA ; décochée, l'aide prévue ne bouge pas.
  const payeur = ["locataire", "caf", "msa", "autre"].includes(texte(f, "payeur")) ? texte(f, "payeur") : "locataire";
  const { error } = await supabase.rpc("rapprocher_ligne", {
    p_ligne: texte(f, "ligne"), p_bail: texte(f, "bail"), p_forcer: f.get("forcer") === "on", p_payeur: payeur, p_mensuel: f.get("mensuel") === "on",
  });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  // La ligne quitte la liste : le message passe par l'adresse pour ne pas disparaître avec elle. Un repère change à chaque rapprochement :
  // sans lui, deux rapprochements de suite mènent à la même adresse, la page ne se renouvelle pas et le bouton reste sur « Un instant… ».
  redirect(`/rapprochement?ok=ligne&r=${Date.now().toString(36)}#a-traiter`);
}

export async function ignorerLigne(f: FormData) {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("ignorer_ligne", { p_ligne: texte(f, "ligne") });
  if (error) console.error("ignorer_ligne", error.code);
  revalidatePath("/", "layout");
}

export async function reprendreLigne(f: FormData) {
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("reprendre_ligne", { p_ligne: texte(f, "ligne") });
  if (error) console.error("reprendre_ligne", error.code);
  revalidatePath("/", "layout");
}

/** Rapproche d'un coup toutes les entrées dont le nom ET le montant correspondent à une seule location. */
export async function rapprocherLesSurs() {
  const { organisation } = await contexte();
  const supabase = await supabaseServeur();
  const [candidats, { data }] = await Promise.all([
    lireCandidats(organisation.id),
    supabase.from("releves_lignes").select("id, date_operation, libelle, montant_cents").eq("organisation_id", organisation.id).eq("statut", "a_traiter").order("date_operation").limit(1000),
  ]);
  let fait = 0, echecs = 0;
  for (const l of (data ?? []) as Pick<LigneEnBase, "id" | "date_operation" | "libelle" | "montant_cents">[]) {
    const p = proposer({ date: l.date_operation, libelle: l.libelle, montantCents: l.montant_cents }, candidats);
    if (p?.sur !== "nom et montant") continue;
    const { error } = await supabase.rpc("rapprocher_ligne", { p_ligne: l.id, p_bail: p.bailId });
    if (error) echecs++; else fait++;
  }
  revalidatePath("/", "layout");
  // Les entrées signalées comme doublons probables ne partent jamais en lot : elles se confirment une par une.
  redirect(`/rapprochement?ok=lot&faits=${fait}&echecs=${echecs}#a-traiter`);
}
