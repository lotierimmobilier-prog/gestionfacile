"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { aujourdhuiParis } from "./dates";
import { lireErreur } from "./erreurs";
import { lireLocation, nomLocataires } from "./locations";
import { erreurReprise, lireParametresReprise, planningReprise } from "./reprise";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

/** Crée dans « Tâches » les rappels du planning du congé : préparer, envoyer, date limite, départ. */
export async function ajouterRappelsReprise(_: Retour, f: FormData): Promise<Retour> {
  const c = await contexte();
  const location = await lireLocation(String(f.get("bail") ?? ""));
  if (!location || location.statut !== "actif" || (location.type !== "vide" && location.type !== "meuble")) return { erreur: "Cette location ne peut pas faire l'objet d'un congé pour reprise." };
  const p = lireParametresReprise(Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>);
  const e = erreurReprise(p, location.type);
  if (e) return { erreur: e };
  const planning = planningReprise({ motif: p.motif, type: location.type, dateDebut: location.date_debut, dateFin: location.date_fin, societe: c.organisation.type === "sci", aujourdhui: aujourdhuiParis(), remise: p.remise });
  const nom = nomLocataires(location);
  const lignes = planning.jalons.map((j) => ({
    organisation_id: c.organisation.id, lot_id: location.lot_id, titre: `${p.motif === "vente" ? "Vente" : "Reprise"}, ${nom} : ${j.titre}`.slice(0, 200), echeance: j.date, repetition: "aucune", notes: j.detail.slice(0, 500),
  }));
  const { error } = await (await supabaseServeur()).from("rappels").insert(lignes);
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/", "layout");
  return { info: `${lignes.length} tâches ajoutées à votre liste, aux dates du planning.` };
}
