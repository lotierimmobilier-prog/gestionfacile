// Catégories de dépenses : elles disent si la dépense se récupère auprès du locataire
// (régularisation des charges) et où elle ira dans l'aide à la déclaration.
export const CATEGORIES_DEPENSE = [
  { groupe: "Charges récupérables auprès du locataire", categories: [
    { code: "entretien_recuperable", libelle: "Entretien de l'immeuble et des équipements" },
    { code: "consommations_communes", libelle: "Eau, électricité et chauffage collectifs" },
    { code: "teom", libelle: "Taxe d'enlèvement des ordures ménagères" },
    { code: "autre_recuperable", libelle: "Autre charge récupérable" },
  ] },
  { groupe: "Charges du propriétaire", categories: [
    { code: "travaux", libelle: "Réparations, entretien et travaux" },
    { code: "assurance", libelle: "Assurance" },
    { code: "taxe_fonciere", libelle: "Taxe foncière" },
    { code: "copropriete", libelle: "Charges de copropriété non récupérables" },
    { code: "gestion", libelle: "Frais de gestion" },
    { code: "interets_emprunt", libelle: "Intérêts d'emprunt" },
    { code: "autre_deductible", libelle: "Autre charge déductible" },
    { code: "non_deductible", libelle: "Dépense non déductible" },
  ] },
] as const;

export type CategorieDepense = (typeof CATEGORIES_DEPENSE)[number]["categories"][number]["code"];
export type Depense = {
  id: string; lot_id: string | null; date_paiement: string; libelle: string; fournisseur: string | null;
  montant_cents: number; categorie: CategorieDepense; recuperable: boolean; annulee_le: string | null;
  /** La facture jointe : un document du compte. */
  document_id?: string | null;
  /** Compte agence : à qui la dépense est imputée (un seul des trois, ou aucun) ; `frais_agence` : frais propres de l'agence, jamais imputés à un propriétaire. */
  mandat_id?: string | null; immeuble_id?: string | null; frais_agence?: boolean;
};

export const libelleCategorie = (code: string) =>
  CATEGORIES_DEPENSE.flatMap((g) => g.categories as readonly { code: string; libelle: string }[]).find((c) => c.code === code)?.libelle ?? code;
