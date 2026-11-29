// Carnet d'adresses et travaux : les listes de choix et leurs libellés.
export const CATEGORIES_CONTACT = [
  { code: "prestataire", libelle: "Prestataire (artisan, entreprise)" }, { code: "syndic", libelle: "Syndic" }, { code: "assurance", libelle: "Assurance" },
  { code: "notaire", libelle: "Notaire" }, { code: "administration", libelle: "Administration" }, { code: "autre", libelle: "Autre" },
] as const;
export const libelleContact = (code: string) => CATEGORIES_CONTACT.find((c) => c.code === code)?.libelle.replace(/ \(.*\)$/, "") ?? code;

export const NATURES_TRAVAUX = [
  { code: "reparation", libelle: "Réparation" }, { code: "entretien", libelle: "Entretien" }, { code: "amelioration", libelle: "Amélioration" },
  { code: "sinistre", libelle: "Sinistre" }, { code: "visite", libelle: "Visite ou contrôle" }, { code: "autre", libelle: "Autre" },
] as const;
export const libelleNature = (code: string) => NATURES_TRAVAUX.find((n) => n.code === code)?.libelle ?? code;

export const STATUTS_TRAVAUX = [
  { code: "demande", libelle: "Demande du locataire" }, { code: "a_faire", libelle: "À faire" }, { code: "en_cours", libelle: "En cours" }, { code: "termine", libelle: "Terminée" }, { code: "annule", libelle: "Annulée" },
] as const;
export const libelleStatut = (code: string) => STATUTS_TRAVAUX.find((s) => s.code === code)?.libelle ?? code;

export type Contact = { id: string; nom: string; categorie: string; societe: string | null; telephone: string | null; email: string | null; adresse: string | null; notes: string | null };
export type Intervention = {
  id: string; lot_id: string; bail_id: string | null; contact_id: string | null; titre: string; description: string | null; nature: string; statut: string;
  date_prevue: string | null; date_realisee: string | null; cout_cents: number | null; created_at: string; origine?: string;
};

/** Numéro de téléphone pour un lien « appeler » : chiffres et + seulement. */
export const lienTelephone = (t: string) => `tel:${t.replace(/[^\d+]/g, "")}`;

/** Couleur de la pastille d'état d'une intervention. */
export const TON_STATUT: Record<string, "neutre" | "ok" | "alerte" | "bloquant" | "marque"> = { demande: "bloquant", a_faire: "alerte", en_cours: "marque", termine: "ok", annule: "neutre" };
