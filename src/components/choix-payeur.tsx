"use client";

import { useState } from "react";
import { classeSaisie } from "./ui";

export type Payeur = "locataire" | "caf" | "msa" | "autre";
const LIBELLES: Record<Payeur, string> = { locataire: "Le locataire", caf: "La CAF", msa: "La MSA", autre: "Un autre payeur" };

/**
 * « Payé par » d'une entrée du relevé : prérempli d'après le libellé (CAF ou MSA reconnue), modifiable.
 * Pour la CAF et la MSA, la case « Versement mensuel de l'aide » (cochée par défaut) décide si ce versement devient l'aide prévue :
 * on la décoche pour un versement de rattrapage, qui solde un reliquat sans changer l'aide du mois.
 */
export function ChoixPayeur({ initial, intitule }: { initial: Payeur; intitule: string }) {
  const [payeur, setPayeur] = useState<Payeur>(initial);
  const aide = payeur === "caf" || payeur === "msa";
  return (
    <>
      <select name="payeur" value={payeur} onChange={(e) => setPayeur(e.target.value as Payeur)} aria-label={`Payé par, ${intitule}`} className={`${classeSaisie} w-full max-w-72`}>
        {(Object.keys(LIBELLES) as Payeur[]).map((p) => <option key={p} value={p}>Payé par : {LIBELLES[p].toLowerCase()}</option>)}
      </select>
      {aide && (
        <label className="flex basis-full items-start gap-2 text-sm">
          <input type="checkbox" name="mensuel" defaultChecked className="mt-0.5 h-4 w-4 accent-(--color-email)" />
          <span>Versement mensuel de l'aide <span className="text-zinc">(il devient l'aide prévue ; décochez pour un versement de rattrapage)</span></span>
        </label>
      )}
    </>
  );
}
