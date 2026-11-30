// Le solde d'une location : UN calcul, fait par la base (vue `baux_soldes`, fonction `solde_location`), lu partout de la même façon.
// Liste des locations, fiche, tableau de bord, loyers, appel de loyer : tous affichent « En retard (échu) » et « À venir (appelé, non échu) »
// avec ces deux libellés, au même endroit. Les loyers repris à l'entrée du bail (migration 70) n'existent pas dans les échéances : ils n'y figurent jamais.
// Tous les montants sont en centimes entiers. Aucun import « serveur » ici : ces fonctions se testent seules.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EcheanceEtat } from "./types";

export const LIBELLE_EN_RETARD = "En retard (échu)";
export const LIBELLE_A_VENIR = "À venir (appelé, non échu)";
export const LIBELLE_AVANCE = "Avance du locataire";
/** Une échéance à laquelle il manque un euro ou moins est réputée payée (même tolérance que la base). */
export const TOLERANCE_CENTS = 100;

export type SoldeLocation = {
  bailId: string;
  /** Tout ce qui a été appelé, tout ce qui a été reçu, et le solde comptable (positif : le locataire doit). */
  appeleCents: number; recuCents: number; soldeCents: number;
  /** Échu et non réglé. */
  enRetardCents: number;
  /** Appelé, pas encore échu. */
  aVenirCents: number;
  /** Trop-perçu ou avance de reprise : il s'impute tout seul sur les prochains loyers. */
  avanceCents: number;
  /** Loyers antérieurs à la gestion (information) : jamais inclus dans les montants ci-dessus. */
  reprisCents: number; reprisJusquAu: string | null;
  /** La part de l'avance qui vient de la reprise du bail (elle n'est pas un paiement reçu). */
  creditRepriseCents: number;
};

type Nombre = number | string | null | undefined;
type LigneSolde = {
  bail_id: string; appele_cents: Nombre; recu_cents: Nombre; solde_cents: Nombre;
  en_retard_cents?: Nombre; a_venir_cents?: Nombre; avance_cents?: Nombre; repris_cents?: Nombre; repris_jusqu_au?: string | null; credit_reprise_cents?: Nombre;
};
const n = (v: Nombre) => Number(v ?? 0);

export const COLONNES_SOLDE = "bail_id, appele_cents, recu_cents, solde_cents, en_retard_cents, a_venir_cents, avance_cents, repris_cents, repris_jusqu_au, credit_reprise_cents";

export function versSolde(l: LigneSolde): SoldeLocation {
  return { bailId: l.bail_id, appeleCents: n(l.appele_cents), recuCents: n(l.recu_cents), soldeCents: n(l.solde_cents),
    enRetardCents: Math.max(0, n(l.en_retard_cents)), aVenirCents: Math.max(0, n(l.a_venir_cents)), avanceCents: Math.max(0, n(l.avance_cents)),
    reprisCents: n(l.repris_cents), reprisJusquAu: l.repris_jusqu_au ?? null, creditRepriseCents: Math.max(0, n(l.credit_reprise_cents)) };
}

export const soldeNul = (bailId: string): SoldeLocation => ({ bailId, appeleCents: 0, recuCents: 0, soldeCents: 0, enRetardCents: 0, aVenirCents: 0, avanceCents: 0, reprisCents: 0, reprisJusquAu: null, creditRepriseCents: 0 });

/** Le solde d'une location (lecture de la vue : les droits du compte s'appliquent). */
export async function getSoldeLocation(supabase: SupabaseClient, bailId: string): Promise<SoldeLocation> {
  const { data } = await supabase.from("baux_soldes").select(COLONNES_SOLDE).eq("bail_id", bailId).maybeSingle();
  return data ? versSolde(data as LigneSolde) : soldeNul(bailId);
}

/** Les soldes de toutes les locations d'un compte, par identifiant de bail. */
export async function getSoldesLocations(supabase: SupabaseClient, organisationId: string): Promise<Map<string, SoldeLocation>> {
  const { data } = await supabase.from("baux_soldes").select(COLONNES_SOLDE).eq("organisation_id", organisationId);
  return new Map(((data ?? []) as LigneSolde[]).map((l) => [l.bail_id, versSolde(l)]));
}

/**
 * Le même calcul que la vue, à partir d'échéances déjà lues (pour un écran qui les a sous la main) : « en retard » = reste dû des échéances
 * marquées en retard ; « à venir » = reste dû des autres échéances non payées. Les loyers repris n'étant pas des échéances, ils n'y entrent jamais.
 */
export function soldeDepuisEcheances(echeances: Pick<EcheanceEtat, "statut" | "reste_cents" | "en_retard">[]): { enRetardCents: number; aVenirCents: number } {
  let enRetardCents = 0, aVenirCents = 0;
  for (const e of echeances) {
    if (e.statut === "paye") continue;
    if (e.en_retard) enRetardCents += e.reste_cents; else aVenirCents += e.reste_cents;
  }
  return { enRetardCents, aVenirCents };
}

export type LigneSoldeAffichee = { code: "en_retard" | "a_venir" | "avance"; libelle: string; cents: number };

/** Les lignes à afficher, dans cet ordre et avec ces libellés, partout. Une ligne à zéro n'est pas affichée. */
export function lignesSolde(s: SoldeLocation): LigneSoldeAffichee[] {
  const l: LigneSoldeAffichee[] = [];
  if (s.enRetardCents > 0) l.push({ code: "en_retard", libelle: LIBELLE_EN_RETARD, cents: s.enRetardCents });
  if (s.aVenirCents > 0) l.push({ code: "a_venir", libelle: LIBELLE_A_VENIR, cents: s.aVenirCents });
  if (s.avanceCents > 0) l.push({ code: "avance", libelle: LIBELLE_AVANCE, cents: s.avanceCents });
  return l;
}

/** Vrai quand rien n'est échu et impayé (un loyer à venir ne rend pas la location « en retard »). */
export const estAJour = (s: SoldeLocation) => s.enRetardCents <= 0;
