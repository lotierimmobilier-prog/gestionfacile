"use server";

import { revalidatePath } from "next/cache";
import { supabaseServeur } from "./supabase/serveur";
import { contexte } from "./session";
import { lireErreur } from "./erreurs";
import { deposerDocument } from "./depot-document";
import { aujourdhuiParis } from "./dates";
import { messageMontant, versCentimes } from "./saisie";
import type { Retour } from "./actions-compte";
import { lireCible } from "./rapports-agence";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

export async function enregistrerDepense(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  const montant = versCentimes(texte(f, "montant"));
  if (!texte(f, "libelle")) return { erreur: "Décrivez la dépense en quelques mots." };
  if (montant === null || montant <= 0) return { erreur: messageMontant(texte(f, "montant"), "La dépense doit être un montant positif.", "Indiquez le montant payé. Exemple : 180 ou 180,50.") };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte(f, "date"))) return { erreur: "Indiquez la date du paiement." };
  const supabase = await supabaseServeur();
  // Compte agence : le menu « Dépense imputée à » (champ « cible ») dit à qui la dépense est imputée, et la base refuse « Tous » (GF350).
  // Autres comptes : le menu des logements (champ « lot »), vide pour « Tous », comme avant.
  const cible = f.has("cible") ? lireCible(texte(f, "cible")) : null;
  if (f.has("cible") && !cible) return { erreur: "Choisissez à quoi la dépense est imputée : un logement, un immeuble, un propriétaire ou les frais de l'agence." };
  const lotDeLaDepense = cible ? (cible.portee === "logement" ? cible.cible : null) : texte(f, "lot") || null;
  const { data: depenseId, error } = cible
    ? await supabase.rpc("enregistrer_depense_rattachee", {
        p_org: organisation.id, p_portee: cible.portee, p_cible: cible.cible, p_date: texte(f, "date"), p_libelle: texte(f, "libelle"),
        p_fournisseur: texte(f, "fournisseur") || null, p_montant_cents: montant, p_categorie: texte(f, "categorie"),
      })
    : await supabase.rpc("enregistrer_depense", {
        p_org: organisation.id, p_lot: lotDeLaDepense, p_date: texte(f, "date"), p_libelle: texte(f, "libelle"),
        p_fournisseur: texte(f, "fournisseur") || null, p_montant_cents: montant, p_categorie: texte(f, "categorie"),
      });
  if (error) return { erreur: lireErreur(error).message };
  // La facture (PDF ou photo) se joint à la dépense : elle est rangée dans les documents, catégorie « facture », au logement concerné.
  const fichier = f.get("fichier");
  if (fichier instanceof File && fichier.size > 0) {
    const depot = await deposerDocument(f, { lot: lotDeLaDepense }, "facture");
    if (!depot.ok) { revalidatePath("/", "layout"); return { erreur: `La dépense est enregistrée, mais la facture n'a pas pu être jointe : ${depot.erreur} Vous pouvez la déposer dans « Documents ».` }; }
    const lien = await supabase.rpc("rattacher_facture_depense", { p_depense: depenseId as string, p_document: depot.id });
    if (lien.error) { revalidatePath("/", "layout"); return { erreur: `La dépense est enregistrée, mais la facture n'a pas pu lui être rattachée : ${lireErreur(lien.error).message}` }; }
    revalidatePath("/", "layout");
    return { info: "Dépense enregistrée, facture jointe." };
  }
  revalidatePath("/", "layout");
  return { info: "Dépense enregistrée." };
}

/** Compte agence : rattache une ancienne dépense « Tous » (ou d'un immeuble devenu mixte) à un logement, un immeuble, un propriétaire ou aux frais de l'agence. Tracé, réversible. */
export async function reaffecterDepense(_: Retour, f: FormData): Promise<Retour> {
  const cible = lireCible(texte(f, "cible"));
  if (!cible || cible.portee === "tous") return { erreur: "Choisissez à quoi rattacher cette dépense : un logement, un immeuble, un propriétaire ou les frais de l'agence." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("reaffecter_depense", { p_depense: texte(f, "depense"), p_portee: cible.portee, p_cible: cible.cible });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: "Dépense réaffectée. Vous pouvez annuler cette réaffectation tant que vous le souhaitez." };
}

export async function annulerReaffectation(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_reaffectation_depense", { p_depense: texte(f, "depense") });
  revalidatePath("/", "layout");
}

export async function annulerDepense(f: FormData) {
  const supabase = await supabaseServeur();
  await supabase.rpc("annuler_depense", { p_depense: texte(f, "depense") });
  revalidatePath("/", "layout");
}

/** Fiche du logement : les champs qui comptent pour le bail et la révision du loyer. */
export async function enregistrerLogement(_: Retour, f: FormData): Promise<Retour> {
  if (!texte(f, "designation")) return { erreur: "Donnez un nom à ce logement." };
  const codePostal = texte(f, "code_postal");
  if (codePostal && !/^\d{5}$/.test(codePostal)) return { erreur: "Le code postal comporte 5 chiffres." };
  const surface = texte(f, "surface") ? Number(texte(f, "surface").replace(",", ".")) : null;
  if (surface !== null && !(surface > 0 && surface < 100000)) return { erreur: "La surface n'est pas lisible. Exemple : 46 ou 46,5." };
  const pieces = texte(f, "pieces") ? Number.parseInt(texte(f, "pieces"), 10) : null;
  if (pieces !== null && !(pieces > 0)) return { erreur: "Le nombre de pièces n'est pas lisible." };
  let prixAchat: number | null = null;
  if (texte(f, "prix_achat")) {
    prixAchat = versCentimes(texte(f, "prix_achat"));
    if (prixAchat === null || prixAchat <= 0) return { erreur: "Le prix d'achat n'est pas lisible. Exemple : 185000 ou 185 000,00." };
  }
  if (texte(f, "date_achat") && !/^\d{4}-\d{2}-\d{2}$/.test(texte(f, "date_achat"))) return { erreur: "La date d'achat n'est pas valable." };
  const reference = texte(f, "reference_fiscale").toUpperCase().replace(/[\s.-]/g, "");
  if (reference && !/^[A-Z0-9]{6,20}$/.test(reference)) return { erreur: "La référence fiscale se compose de 6 à 20 lettres et chiffres. Exemple : 69123A456789." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.from("lots").update({
    reference_fiscale: reference || null,
    prix_achat_cents: prixAchat, date_achat: texte(f, "date_achat") || null, immeuble_id: texte(f, "immeuble") || null,
    designation: texte(f, "designation"), adresse: texte(f, "adresse") || null, code_postal: codePostal || null, ville: texte(f, "ville") || null,
    type: texte(f, "type"), meuble: f.get("meuble") === "on", surface_m2: surface, nb_pieces: pieces,
    dpe_classe: texte(f, "dpe_classe") || null, dpe_date: texte(f, "dpe_date") || null,
  }).eq("id", texte(f, "id"));
  if (error) return { erreur: lireErreur(error).message };
  // Compte d'agence : propriétaire choisi dans la liste, ou créé ici avec son mandat, puis le logement y est rattaché.
  let mandat = texte(f, "mandat");
  if (texte(f, "nouveau_nom")) {
    const taux = Number(texte(f, "nouveau_taux").replace(",", "."));
    if (!(taux >= 0 && taux <= 30) || !texte(f, "nouveau_taux")) return { erreur: "Fiche enregistrée, mais le propriétaire n'est pas créé : indiquez ses honoraires de gestion (entre 0 et 30 %, exemple : 7)." };
    const debut = texte(f, "nouveau_date") || aujourdhuiParis();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(debut)) return { erreur: "Fiche enregistrée, mais la date de prise d'effet du mandat n'est pas valable." };
    const { organisation } = await contexte();
    const { data: proprietaire, error: e1 } = await supabase.rpc("creer_proprietaire", { p_org: organisation.id, p_donnees: { civilite: "", prenom: texte(f, "nouveau_prenom"), nom: texte(f, "nouveau_nom"), email: texte(f, "nouveau_email"), adresse: "", code_postal: "", ville: "" } });
    if (e1) return { erreur: `Fiche enregistrée, mais le propriétaire n'est pas créé : ${lireErreur(e1).message}` };
    const { data: nouveau, error: e2 } = await supabase.rpc("creer_mandat", { p_proprietaire: proprietaire, p_date_debut: debut, p_taux: taux, p_tva: 20 });
    if (e2) return { erreur: `Fiche enregistrée, mais le mandat n'est pas créé : ${lireErreur(e2).message}` };
    mandat = String(nouveau);
  }
  if (f.has("mandat_avant") && mandat !== texte(f, "mandat_avant") && (mandat || f.has("mandat"))) {
    const { error: e3 } = await supabase.rpc("rattacher_lot", { p_lot: texte(f, "id"), p_mandat: mandat || null });
    if (e3) return { erreur: `Fiche enregistrée, mais le propriétaire n'a pas pu être rattaché : ${lireErreur(e3).message}` };
  }
  revalidatePath("/", "layout");
  return { info: mandat && mandat !== texte(f, "mandat_avant") ? "Fiche enregistrée, propriétaire rattaché au logement." : "Fiche du logement enregistrée." };
}
