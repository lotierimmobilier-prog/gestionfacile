import type { StatutEcheance } from "@/lib/types";
import { Etat } from "./ui";

export const ETATS: Record<StatutEcheance, { libelle: string; ton: "ok" | "alerte" | "bloquant" | "neutre"; point: string }> = {
  paye: { libelle: "Payé", ton: "ok", point: "bg-acquit" },
  partiel: { libelle: "Partiel", ton: "alerte", point: "bg-[#e3a008]" },
  en_retard: { libelle: "En retard", ton: "bloquant", point: "bg-tampon" },
  en_attente: { libelle: "En attente", ton: "neutre", point: "bg-[#b9c4d2]" },
};

export function EtatEcheance({ statut, enRetard }: { statut: StatutEcheance; enRetard?: boolean }) {
  if (statut === "partiel" && enRetard) return <Etat ton="bloquant">Partiel, en retard</Etat>;
  return <Etat ton={ETATS[statut].ton}>{ETATS[statut].libelle}</Etat>;
}
