import type { ReactNode } from "react";
import { immeubleMixte } from "@/lib/rapports-agence";

export type CibleLot = { id: string; designation: string; statut: string; mandat_id?: string | null; immeuble_id?: string | null; est_demo?: boolean };
export type CibleImmeuble = { id: string; nom: string };
export type CibleMandat = { id: string; numero: number; proprietaire: string };

/**
 * Les options du menu « Dépense imputée à » d'un compte agence : à qui est imputée la dépense. Jamais « Tous » : les logements appartiennent à des
 * propriétaires différents, et leur argent ne se mélange pas. Le propriétaire de chaque logement est indiqué pour éviter de se tromper de ligne.
 */
export function OptionsCible({ lots, immeubles, mandats }: { lots: CibleLot[]; immeubles: CibleImmeuble[]; mandats: CibleMandat[] }): ReactNode {
  const proprietaireDe = (mandatId: string | null | undefined) => {
    const m = mandats.find((x) => x.id === mandatId);
    return m ? `${m.proprietaire}, mandat n° ${m.numero}` : "hors mandat";
  };
  return (
    <>
      <option value="" disabled>Choisissez…</option>
      <optgroup label="Un propriétaire (tous les logements de ce seul mandat)">
        {mandats.map((m) => <option key={m.id} value={`mandat:${m.id}`}>{m.proprietaire}, mandat n° {m.numero}</option>)}
      </optgroup>
      <optgroup label="Un logement">
        {lots.map((l) => <option key={l.id} value={`lot:${l.id}`}>{l.designation} ({proprietaireDe(l.mandat_id)})</option>)}
      </optgroup>
      {immeubles.length > 0 && (
        <optgroup label="Un immeuble (réservé aux immeubles d'un seul propriétaire)">
          {immeubles.map((i) => {
            const mixte = immeubleMixte(lots, i.id);
            return <option key={i.id} value={`immeuble:${i.id}`} disabled={mixte}>{i.nom}{mixte ? " (propriétaires différents : choisissez un logement)" : ""}</option>;
          })}
        </optgroup>
      )}
      <optgroup label="L'agence">
        <option value="agence">Frais propres à l'agence (jamais imputés à un propriétaire)</option>
      </optgroup>
    </>
  );
}
