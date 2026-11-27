// Types des tables du socle (lot 1). Ils suivent supabase/migrations.
export type TypeOrganisation = "particulier" | "sci" | "agence";
export type Edition = "particulier" | "pro";
export type Role = "proprietaire" | "gestionnaire" | "comptable" | "assistant" | "lecteur" | "mandant" | "locataire";
export type StatutAbonnement = "actif" | "essai" | "suspendu" | "resilie";
export type StatutLot = "vacant" | "loue" | "vendu" | "perdu";

export type Organisation = { id: string; type: TypeOrganisation; nom: string; lots_annonces: number | null };
export type Plan = {
  code: string; nom: string; edition: Edition; lots_max: number | null;
  prix_mensuel_cents: number | null; essai_jours: number; ordre: number;
};
export type Abonnement = { organisation_id: string; plan_code: string; statut: StatutAbonnement; essai_fin: string | null };
export type Lot = {
  id: string; organisation_id: string; designation: string; adresse: string | null;
  code_postal: string | null; ville: string | null; statut: StatutLot; est_demo: boolean;
};
export type Quota = { utilises: number; maximum: number | null };
