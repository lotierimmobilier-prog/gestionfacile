"use client";

import { useId, useState } from "react";
import { prixPourLogements, type Palier } from "@/lib/tarifs";

const euros = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",").replace(/,00$/, "")} €`;
const REPERES = [1, 5, 10, 20, 30, 40, 50, 70, 100];

/** Le curseur de prix : on choisit son nombre de logements, le prix mensuel (TTC) et le prix annuel s'affichent. Au bout du curseur : logements illimités. */
export function SimulateurPrix({ paliers, gratuits, initial = 5 }: { paliers: Palier[]; gratuits: number; initial?: number }) {
  const id = useId();
  const [n, setN] = useState(initial);
  const prix = prixPourLogements(paliers, n, gratuits);
  const illimite = n >= 100;
  if (paliers.length === 0 || prix === null) return null;
  const an = prix * 12;
  return (
    <div className="rounded-2xl border border-filet bg-page p-5 sm:p-7">
      <h3 className="text-xl font-semibold">Combien ça coûte ?</h3>
      <p className="mt-1 text-[15px] text-zinc">Le prix dépend du nombre de logements, jusqu'à un prix unique pour des logements illimités. Déplacez le curseur.</p>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <p className="text-[17px]" aria-live="polite">
          <span className="chiffres text-3xl font-bold tracking-tight sm:text-4xl">{prix === 0 ? "Gratuit" : `${euros(prix)} par mois`}</span>
          <span className="block text-[15px] text-zinc">{illimite ? "Logements illimités" : `${n} logement${n > 1 ? "s" : ""}`}{prix > 0 ? `, soit ${euros(an)} par an, TTC` : ", sans limite de durée"}</span>
        </p>
      </div>
      <div className="mt-6">
        <label htmlFor={id} className="sr-only">Nombre de logements</label>
        <input id={id} type="range" min={1} max={100} step={1} value={n} onChange={(e) => setN(Number(e.target.value))} aria-valuetext={illimite ? "Logements illimités" : `${n} logements`}
          className="h-2 w-full cursor-pointer accent-(--color-email)" />
        <div aria-hidden="true" className="relative mt-1 h-5 text-[12px] text-zinc">
          {REPERES.map((r) => <span key={r} className="absolute -translate-x-1/2" style={{ left: `${((r - 1) / 99) * 100}%` }}>{r === 100 ? "100+" : r}</span>)}
        </div>
      </div>
      <p className="mt-3 text-sm text-zinc">Prix mensuels TTC, facturés par palier de logements. {gratuits > 0 && <>Les {gratuits} premiers logements sont gratuits. </>}Sans engagement.</p>
    </div>
  );
}
