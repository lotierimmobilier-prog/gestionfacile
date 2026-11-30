// Qui a payé quoi : la part d'une échéance réglée par l'organisme d'aide au logement (CAF ou MSA), pour la quittance et pour l'appel de loyer.
// Les paiements d'un bail s'imputent sur la dette la plus ancienne (voir la vue echeances_etat) : l'échéance k reçoit la tranche [S(k-1), S(k)] du flux des
// paiements, pris dans l'ordre où ils ont été reçus. On reprend cette même tranche et on regarde qui a versé les centimes qu'elle contient.
// Tout est en centimes entiers. Le payeur est déjà porté par chaque paiement (colonne « payeur ») : rien n'est ajouté à la base.
import type { SupabaseClient } from "@supabase/supabase-js";

export type PaiementLoyer = { montant_cents: number; payeur: string };
export type Organisme = "caf" | "msa";
export type PartAide = { aideCents: number; organisme: Organisme | null };

const estAide = (payeur: string): payeur is Organisme => payeur === "caf" || payeur === "msa";

/**
 * Dans le flux des paiements (déjà trié par date de réception), la part versée par un organisme d'aide entre les centimes `debut` (inclus) et `fin` (exclu).
 * L'organisme rendu est celui qui a le plus versé dans la tranche.
 */
export function partAideDansTranche(paiements: PaiementLoyer[], debut: number, fin: number): PartAide {
  let curseur = 0, aide = 0;
  const parOrganisme: Record<Organisme, number> = { caf: 0, msa: 0 };
  for (const p of paiements) {
    const a = curseur, b = curseur + p.montant_cents;
    curseur = b;
    const recouvrement = Math.max(0, Math.min(b, fin) - Math.max(a, debut));
    if (recouvrement > 0 && estAide(p.payeur)) { aide += recouvrement; parOrganisme[p.payeur] += recouvrement; }
    if (curseur >= fin) break;
  }
  return { aideCents: aide, organisme: aide === 0 ? null : parOrganisme.msa > parOrganisme.caf ? "msa" : "caf" };
}

export type EcheancePayee = { id: string; paye_cents: number };

/** La part d'aide de chaque échéance, d'après ce qui a été imputé à chacune (échéances triées comme la vue : par période) et les paiements triés par réception. */
export function partsAideParEcheance(echeances: EcheancePayee[], paiements: PaiementLoyer[]): Map<string, PartAide> {
  const sortie = new Map<string, PartAide>();
  let debut = 0;
  for (const e of echeances) {
    sortie.set(e.id, partAideDansTranche(paiements, debut, debut + e.paye_cents));
    debut += e.paye_cents;
  }
  return sortie;
}

/** Lit les échéances et les paiements des baux donnés et rend, pour chaque échéance, la part payée par la CAF ou la MSA. */
export async function lirePartsAide(client: SupabaseClient, bailIds: string[]): Promise<Map<string, PartAide>> {
  const sortie = new Map<string, PartAide>();
  if (bailIds.length === 0) return sortie;
  const [{ data: ech, error: e1 }, { data: pay, error: e2 }, { data: cred }] = await Promise.all([
    client.from("echeances_etat").select("id, bail_id, periode_debut, nature, paye_cents").in("bail_id", bailIds).order("periode_debut").order("nature"),
    client.from("paiements").select("bail_id, montant_cents, payeur").in("bail_id", bailIds).eq("objet", "loyer").is("annule_le", null).order("date_paiement").order("created_at").order("id"),
    // L'avance reprise à l'entrée du bail règle les premières échéances comme un paiement du locataire : elle ouvre le flux des paiements.
    client.from("baux_soldes").select("bail_id, credit_reprise_cents").in("bail_id", bailIds),
  ]);
  const credits = new Map(((cred ?? []) as { bail_id: string; credit_reprise_cents: number | string | null }[]).map((c) => [c.bail_id, Number(c.credit_reprise_cents ?? 0)]));
  if (e1 || e2) throw new Error(`parts d'aide : ${(e1 ?? e2)?.code ?? "lecture impossible"}`);
  for (const bailId of bailIds) {
    const parts = partsAideParEcheance(
      ((ech ?? []) as { id: string; bail_id: string; paye_cents: number }[]).filter((x) => x.bail_id === bailId),
      [...((credits.get(bailId) ?? 0) > 0 ? [{ montant_cents: credits.get(bailId)!, payeur: "locataire" }] : []),
        ...((pay ?? []) as { bail_id: string; montant_cents: number; payeur: string }[]).filter((x) => x.bail_id === bailId)]);
    for (const [id, part] of parts) sortie.set(id, part);
  }
  return sortie;
}
