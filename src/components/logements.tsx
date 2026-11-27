import Link from "next/link";
import type { ReactNode } from "react";
import type { Lot, StatutLot } from "@/lib/types";
import { Etat, Plaque, numeroDePlaque } from "./ui";

export const STATUTS: Record<StatutLot, { libelle: string; ton: "ok" | "alerte" | "neutre" }> = {
  loue: { libelle: "Loué", ton: "ok" },
  vacant: { libelle: "Vacant", ton: "alerte" },
  vendu: { libelle: "Vendu", ton: "neutre" },
  perdu: { libelle: "Sorti de gestion", ton: "neutre" },
};

export const adresseDe = (lot: Pick<Lot, "adresse" | "code_postal" | "ville">) =>
  [lot.adresse, [lot.code_postal, lot.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ");

/** La liste des logements : une ligne par logement, sa pastille en tête. */
export function Registre({ lots, action }: { lots: Lot[]; action?: (lot: Lot) => ReactNode }) {
  return (
    <ul className="divide-y divide-filet">
      {lots.map((lot, i) => (
        <li key={lot.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4 first:pt-0 last:pb-0">
          <Plaque numero={numeroDePlaque(lot.adresse, i + 1)} />
          <div className="min-w-0 flex-1 basis-48">
            <h3 className="truncate text-[17px] font-semibold leading-snug">
              <Link href={`/biens/${lot.id}`} className="underline-offset-4 hover:text-email hover:underline">{lot.designation}</Link>
            </h3>
            <p className="truncate text-[15px] text-zinc">{adresseDe(lot) || "Adresse à compléter"}</p>
          </div>
          {lot.est_demo && <Etat ton="marque">Exemple</Etat>}
          {(!action || lot.est_demo) && <Etat ton={STATUTS[lot.statut].ton}>{STATUTS[lot.statut].libelle}</Etat>}
          {action?.(lot)}
        </li>
      ))}
    </ul>
  );
}

/** Les places de l'offre : une pastille pleine par logement en gestion, une pastille « libre » par place restante. */
export function Places({ lots, maximum }: { lots: Lot[]; maximum: number }) {
  const comptes = lots.filter((l) => !l.est_demo && (l.statut === "vacant" || l.statut === "loue"));
  return (
    <div className="flex gap-2" role="img" aria-label={`${comptes.length} place${comptes.length > 1 ? "s" : ""} utilisée${comptes.length > 1 ? "s" : ""} sur ${maximum}`}>
      {Array.from({ length: maximum }, (_, i) =>
        comptes[i] ? <Plaque key={i} taille="g" numero={numeroDePlaque(comptes[i].adresse, i + 1)} /> : <Plaque key={i} taille="g" libre />)}
    </div>
  );
}
