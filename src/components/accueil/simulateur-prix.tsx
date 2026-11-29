"use client";

import { useId, useState } from "react";
import { prixPourLogements, type Palier } from "@/lib/tarifs";

const euros = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",").replace(/,00$/, "")} €`;
const REPERES = [1, 5, 10, 20, 30, 40, 50, 70, 100];

/** Le curseur de prix : on choisit son nombre de logements, le prix mensuel (TTC) et le prix annuel s'affichent. Au bout du curseur : logements illimités. */
export function SimulateurPrix({ paliers, gratuits, initial = 5, options = [], titre = "Combien ça coûte ?" }: { paliers: Palier[]; gratuits: number; initial?: number; options?: { code: string; libelle: string; supplement_mensuel_cents: number }[]; titre?: string }) {
  const id = useId();
  const [n, setN] = useState(initial);
  const [choisies, setChoisies] = useState<string[]>(options.map((o) => o.code));
  const prix = prixPourLogements(paliers, n, gratuits);
  const illimite = n >= 100;
  if (paliers.length === 0 || prix === null) return null;
  const supplements = options.filter((o) => choisies.includes(o.code)).reduce((s, o) => s + o.supplement_mensuel_cents, 0);
  const total = prix + (prix > 0 || options.length ? supplements : 0);
  const an = total * 12;
  return (
    <div className="rounded-2xl border border-filet bg-page p-5 sm:p-7">
      <h3 className="text-xl font-semibold">{titre}</h3>
      <p className="mt-1 text-[15px] text-zinc">Le prix dépend du nombre de logements, jusqu'à un prix unique pour des logements illimités. Déplacez le curseur.</p>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <p className="text-[17px]" aria-live="polite">
          <span className="chiffres text-3xl font-bold tracking-tight sm:text-4xl">{total === 0 ? "Gratuit" : `${euros(total)} par mois`}</span>
          <span className="block text-[15px] text-zinc">{illimite ? "Logements illimités" : `${n} logement${n > 1 ? "s" : ""}`}{total > 0 ? `, soit ${euros(an)} par an, TTC` : ", sans limite de durée"}</span>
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
      {options.length > 0 && (
        <fieldset className="mt-6">
          <legend className="text-[15px] font-semibold">Options</legend>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {options.map((o) => (
              <li key={o.code}>
                <label className="flex items-start gap-3 rounded-xl border border-filet p-3 text-[15px]">
                  <input type="checkbox" checked={choisies.includes(o.code)} onChange={(e) => setChoisies((c) => (e.target.checked ? [...c, o.code] : c.filter((x) => x !== o.code)))} className="mt-0.5 h-5 w-5 shrink-0 accent-(--color-email)" />
                  <span className="min-w-0 flex-1">{o.libelle}<span className="block text-sm text-zinc">{o.supplement_mensuel_cents > 0 ? `+ ${euros(o.supplement_mensuel_cents)} par mois` : "Incluse"}</span></span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <p className="mt-3 text-sm text-zinc">Prix mensuels TTC, facturés par palier de logements. {gratuits > 0 && <>Les {gratuits} premiers logements sont gratuits. </>}<strong className="text-encre">Sans durée d'engagement : vous êtes libre.</strong></p>
    </div>
  );
}
