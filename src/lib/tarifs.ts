// Tarif par paliers de logements : le prix mensuel (TTC, en centimes) dépend du nombre de logements, jusqu'à un prix « logements illimités ».
// Les paliers vivent en base (table paliers_tarifs) ; ce fichier ne fait que les lire et les calculer.
export type Palier = { lots_max: number | null; prix_mensuel_cents: number };

/** Le prix mensuel pour `n` logements : gratuit jusqu'à `gratuits`, puis le premier palier qui couvre `n`, sinon le prix illimité. null si aucun tarif n'est défini. */
export function prixPourLogements(paliers: Palier[], n: number, gratuits: number): number | null {
  if (n <= gratuits) return 0;
  const bornes = paliers.filter((p) => p.lots_max !== null).sort((a, b) => (a.lots_max as number) - (b.lots_max as number));
  const palier = bornes.find((p) => (p.lots_max as number) >= n);
  if (palier) return palier.prix_mensuel_cents;
  return paliers.find((p) => p.lots_max === null)?.prix_mensuel_cents ?? null;
}

/** Le plus petit nombre de logements qu'une offre payante peut vendre : celui qui suit la limite de l'offre gratuite (lue en base). Sous cette limite, le logement est gratuit. */
export const logementsMinimumPayant = (gratuits: number) => Math.max(1, gratuits + 1);

/** Le prix « logements illimités » et le premier prix payant. */
export const prixIllimite = (paliers: Palier[]) => paliers.find((p) => p.lots_max === null)?.prix_mensuel_cents ?? null;
export const premierPrix = (paliers: Palier[]) => [...paliers].sort((a, b) => a.prix_mensuel_cents - b.prix_mensuel_cents)[0]?.prix_mensuel_cents ?? null;
