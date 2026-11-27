// Miroir, pour l'interface, des fonctions private.peut_* de la base.
// La base reste seule juge : ces fonctions ne servent qu'à masquer ou griser.
import type { Role } from "./types";

const GESTION: Role[] = ["proprietaire", "gestionnaire", "comptable", "assistant", "lecteur"];

export const estRoleDeGestion = (role: Role) => GESTION.includes(role);
export const peutLire = estRoleDeGestion;
export const peutGerer = (role: Role) => role === "proprietaire" || role === "gestionnaire" || role === "assistant";
export const peutComptabiliser = (role: Role) => role === "proprietaire" || role === "gestionnaire" || role === "comptable";
export const estProprietaire = (role: Role) => role === "proprietaire";

export const LIBELLE_ROLE: Record<Role, string> = {
  proprietaire: "Propriétaire du compte",
  gestionnaire: "Gestionnaire",
  comptable: "Comptable",
  assistant: "Assistant·e",
  lecteur: "Lecture seule",
  mandant: "Propriétaire client",
  locataire: "Locataire",
};
