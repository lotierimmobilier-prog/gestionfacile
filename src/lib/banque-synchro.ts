import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dateDepartSynchro, type CompteBanque } from "./open-banking";
import { ErreurAgregateur, lireEntrees, lireErreurAgregateur } from "./open-banking-api";

export type Connexion = { id: string; organisation_id: string; banque?: string; comptes: CompteBanque[]; derniere_synchro: string | null };
export type BilanSynchro = { importees: number; doublons: number; ignorees: number; erreur: string | null; expiree: boolean };

/**
 * Lit les nouvelles entrées d'argent de chaque compte d'une connexion et les verse dans les relevés à rapprocher.
 * Un compte qui échoue n'empêche pas les autres ; la date de dernière réussite n'avance que si tout a réussi (sinon
 * la prochaine lecture repart de plus tôt, et le dédoublonnage évite les doublons).
 */
export async function synchroniserConnexion(service: SupabaseClient, c: Connexion, o: { maintenant?: Date; psu?: Record<string, string> | null } = {}): Promise<BilanSynchro> {
  const maintenant = o.maintenant ?? new Date();
  const depuis = dateDepartSynchro(c.derniere_synchro, maintenant);
  const bilan: BilanSynchro = { importees: 0, doublons: 0, ignorees: 0, erreur: null, expiree: false };
  const lignes: { date: string; libelle: string; montant_cents: number; reference?: string }[] = [];
  for (const compte of c.comptes) {
    try {
      const e = await lireEntrees(compte, depuis, { psu: o.psu });
      bilan.ignorees += e.ignorees;
      lignes.push(...e.lignes.map((l) => ({ date: l.date, libelle: l.libelle, montant_cents: l.montantCents, ...(l.reference ? { reference: l.reference } : {}) })));
    } catch (e) {
      const lue = e instanceof ErreurAgregateur ? lireErreurAgregateur(e.status, e.code) : { message: "Votre banque n'a pas pu être lue. Nouvelle tentative plus tard.", autorisationPerdue: false };
      bilan.erreur = lue.message;
      if (lue.autorisationPerdue) bilan.expiree = true;
    }
  }
  if (lignes.length) {
    const { data, error } = await service.rpc("importer_operations_banque", { p_connexion: c.id, p_lignes: lignes });
    if (error) bilan.erreur = `Import impossible (${error.code}).`;
    else { const r = data as { importees: number; doublons: number }; bilan.importees = r.importees; bilan.doublons = r.doublons; }
  }
  await service.rpc("noter_synchro", { p_connexion: c.id, p_erreur: bilan.erreur, p_expiree: bilan.expiree });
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
