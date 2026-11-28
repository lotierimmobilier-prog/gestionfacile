"use server";

import { revalidatePath } from "next/cache";
import type { Retour } from "./actions-compte";
import { lireErreur } from "./erreurs";
import { defautModele } from "./modeles";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

export async function enregistrerModele(_: Retour, f: FormData): Promise<Retour> {
  const { organisation } = await contexte();
  const modele = { titre: String(f.get("titre") ?? ""), corps: String(f.get("corps") ?? "") };
  const defaut = defautModele(modele);
  if (defaut) return { erreur: defaut };
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("enregistrer_modele", { p_org: organisation.id, p_code: String(f.get("code") ?? ""), p_titre: modele.titre, p_corps: modele.corps });
  if (error) return { erreur: lireErreur(error).message };
  revalidatePath("/modeles");
  return { info: "Modèle enregistré. Il servira aux prochaines relances." };
}

export async function retablirModele(f: FormData) {
  const { organisation } = await contexte();
  const supabase = await supabaseServeur();
  const { error } = await supabase.rpc("retablir_modele", { p_org: organisation.id, p_code: String(f.get("code") ?? "") });
  if (error) console.error("retablir_modele", error.code);
  revalidatePath("/modeles");
}
