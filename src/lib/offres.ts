import type { Abonnement, Edition, Quota, TypeOrganisation } from "./types";

export const editionDe = (type: TypeOrganisation): Edition => (type === "agence" ? "pro" : "particulier");

export type EtatQuota = { illimite: boolean; restants: number | null; atteint: boolean };

export function etatQuota({ utilises, maximum }: Quota): EtatQuota {
  if (maximum === null) return { illimite: true, restants: null, atteint: false };
  const restants = Math.max(0, maximum - utilises);
  return { illimite: false, restants, atteint: restants === 0 };
}

/** Jours d'essai restants (0 = dernier jour, négatif = essai terminé) ; null hors essai. */
export function joursEssaiRestants(abonnement: Pick<Abonnement, "statut" | "essai_fin">, maintenant: Date): number | null {
  if (abonnement.statut !== "essai" || !abonnement.essai_fin) return null;
  // La date du jour se lit à Paris, quel que soit le fuseau du serveur.
  const aujourdhui = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(maintenant);
  const jour = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  return Math.round((jour(abonnement.essai_fin) - jour(aujourdhui)) / 86_400_000);
}

/** Lots compris dans l'offre gratuite à l'origine. La valeur qui fait foi est plans.lots_max en base (voir offre-gratuite.ts). */
export const LOTS_GRATUITS = 2;

export function offreConseillee(type: TypeOrganisation, lotsAnnonces: number, lotsGratuits = LOTS_GRATUITS): "gratuit" | "plus" | "pro" {
  if (type === "agence") return "pro";
  return lotsAnnonces > lotsGratuits ? "plus" : "gratuit";
}
