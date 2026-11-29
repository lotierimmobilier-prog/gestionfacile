import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dateDepartSynchro, type CompteBanque } from "./open-banking";
import { lireEntrees } from "./open-banking-api";

export type Connexion = { id: string; organisation_id: string; comptes: CompteBanque[]; derniere_synchro: string | null };
export type BilanSynchro = { importees: number; doublons: number; ignorees: number; erreur: string | null };

/**
 * Lit les nouvelles entrées d'argent de chaque compte d'une connexion et les verse dans les relevés à rapprocher.
 * Un compte qui échoue n'empêche pas les autres ; la date de dernière réussite n'avance que si tout a réussi (sinon
 * la prochaine lecture repart de plus tôt, et le dédoublonnage évite les doublons).
 */
export async function synchroniserConnexion(service: SupabaseClient, c: Connexion, maintenant = new Date()): Promise<BilanSynchro> {
  const depuis = dateDepartSynchro(c.derniere_synchro, maintenant);
  const bilan: BilanSynchro = { importees: 0, doublons: 0, ignorees: 0, erreur: null };
  const lignes: { date: string; libelle: string; montant_cents: number }[] = [];
  for (const compte of c.comptes) {
    try {
      const e = await lireEntrees(compte.uid, depuis);
      bilan.ignorees += e.ignorees;
      lignes.push(...e.lignes.map((l) => ({ date: l.date, libelle: l.libelle, montant_cents: l.montantCents })));
    } catch (e) {
      bilan.erreur = (e as Error).message.slice(0, 300);
    }
  }
  if (lignes.length) {
    const { data, error } = await service.rpc("importer_operations_banque", { p_connexion: c.id, p_lignes: lignes });
    if (error) bilan.erreur = `Import impossible (${error.code}).`;
    else { const r = data as { importees: number; doublons: number }; bilan.importees = r.importees; bilan.doublons = r.doublons; }
  }
  await service.rpc("noter_synchro", { p_connexion: c.id, p_erreur: bilan.erreur });
  return bilan;
}

/** Passage quotidien : toutes les connexions actives des comptes dont l'offre comprend la synchronisation. */
export async function synchroniserToutes(service: SupabaseClient) {
  const { data, error } = await service.rpc("connexions_a_synchroniser");
  if (error) throw new Error(`connexions_a_synchroniser : ${error.code}`);
  const total = { connexions: 0, importees: 0, echecs: 0 };
  for (const c of (data ?? []) as Connexion[]) {
    total.connexions++;
    try {
      const b = await synchroniserConnexion(service, c);
      total.importees += b.importees;
      if (b.erreur) total.echecs++;
    } catch { total.echecs++; }
  }
  return total;
}
