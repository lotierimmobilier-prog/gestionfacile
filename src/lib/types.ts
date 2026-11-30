// Types des tables du socle (lot 1). Ils suivent supabase/migrations.
export type TypeOrganisation = "particulier" | "sci" | "agence";
export type Edition = "particulier" | "pro";
export type Role = "proprietaire" | "gestionnaire" | "comptable" | "assistant" | "lecteur" | "mandant" | "locataire";
export type StatutAbonnement = "actif" | "essai" | "suspendu" | "resilie";
export type StatutLot = "vacant" | "loue" | "vendu" | "perdu";

export type Organisation = { id: string; type: TypeOrganisation; nom: string; lots_annonces: number | null; adresse: string | null; code_postal: string | null; ville: string | null };
export type Plan = {
  code: string; nom: string; edition: Edition; lots_max: number | null;
  prix_mensuel_cents: number | null; essai_jours: number; ordre: number;
};
export type Abonnement = { organisation_id: string; plan_code: string; statut: StatutAbonnement; essai_fin: string | null };
export type Lot = {
  id: string; organisation_id: string; designation: string; adresse: string | null;
  code_postal: string | null; ville: string | null; statut: StatutLot; est_demo: boolean;
  type: string; meuble: boolean; surface_m2: number | null; nb_pieces: number | null; dpe_classe: string | null; dpe_date: string | null;
  prix_achat_cents?: number | null; date_achat?: string | null; immeuble_id?: string | null;
};
export type Quota = { utilises: number; maximum: number | null };

export type TypeBail = "vide" | "meuble" | "mobilite" | "etudiant" | "garage" | "commercial" | "professionnel";
export type StatutEcheance = "paye" | "partiel" | "en_retard" | "en_attente";
export type Locataire = { id: string; civilite: string | null; prenom: string; nom: string; email: string | null; telephone: string | null; est_demo: boolean; quote_part_bp?: number | null };
export type Bail = {
  id: string; organisation_id: string; lot_id: string; type: TypeBail; date_debut: string; date_fin: string | null;
  loyer_cents: number; charges_cents: number; mode_charges: "provision" | "forfait"; jour_echeance: number;
  depot_garantie_cents: number; statut: "actif" | "termine"; est_demo: boolean;
  revision_clause: boolean; irl_trimestre: number | null; prochaine_revision: string | null;
  /** Aide au logement (CAF ou MSA) : dernier montant connu, repris comme prévision pour le mois suivant. */
  aide_organisme?: "caf" | "msa" | null; aide_cents?: number; aide_maj_le?: string | null;
  /** Date jusqu'à laquelle l'attestation d'assurance habitation reçue du locataire est valable ; vide : aucune attestation notée. */
  assurance_fin?: string | null;
};
export type EcheanceEtat = {
  id: string; bail_id: string; lot_id: string; periode_debut: string; periode_fin: string; date_echeance: string;
  loyer_cents: number; charges_cents: number; total_cents: number; paye_cents: number; reste_cents: number;
  statut: StatutEcheance; en_retard: boolean; nature: "loyer" | "regularisation" | "remboursement" | "reprise";
};
export type Paiement = {
  id: string; bail_id: string; date_paiement: string; montant_cents: number; mode: string; payeur: string;
  note: string | null; annule_le: string | null; annulation_motif: string | null; origine: "encaissement" | "regularisation" | "depot"; objet: "loyer" | "depot_garantie";
};
