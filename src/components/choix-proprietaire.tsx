"use client";

import { useState } from "react";
import { classeSaisie } from "@/components/ui";

export type OptionProprietaire = { mandatId: string; nom: string; numero: number; email: string | null };
const sansAccent = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Choisir un propriétaire en le cherchant par son nom (ou son e-mail, ou son numéro de mandat) : la liste se réduit à mesure qu'on tape,
 * un clic sélectionne. Fonctionne aussi au clavier. La valeur envoyée est l'identifiant du mandat (champ « mandat »).
 */
export function ChoixProprietaire({ options, valeur, desactive = false }: { options: OptionProprietaire[]; valeur: string; desactive?: boolean }) {
  const [choisi, setChoisi] = useState(valeur);
  const [q, setQ] = useState("");
  const actuel = options.find((o) => o.mandatId === choisi) ?? null;
  const mots = sansAccent(q.trim()).split(/\s+/).filter(Boolean);
  const trouves = options.filter((o) => { const foin = sansAccent(`${o.nom} ${o.email ?? ""} mandat ${o.numero} n ${o.numero}`); return mots.every((m) => foin.includes(m)); });
  return (
    <div>
      <input type="hidden" name="mandat" value={choisi} disabled={desactive} />
      {actuel && (
        <p className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl bg-page px-4 py-3">
          <span className="font-semibold">{actuel.nom}</span><span className="text-zinc">mandat n° {actuel.numero}</span>
          {!desactive && <button type="button" onClick={() => setChoisi("")} className="min-h-11 rounded-full px-3 font-semibold text-tampon hover:bg-tampon-pale">Retirer</button>}
        </p>
      )}
      {!desactive && (
        <>
          {options.length === 0 ? <p className="text-[15px] text-zinc">Aucun propriétaire n'existe encore : créez-le ci-dessous.</p> : (
            <>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un propriétaire par son nom" aria-label="Rechercher un propriétaire par son nom"
                autoComplete="off" className={classeSaisie} />
              <ul className="mt-2 max-h-56 overflow-y-auto rounded-2xl border border-filet bg-page" role="listbox" aria-label="Propriétaires">
                {trouves.length === 0 ? <li className="px-4 py-3 text-[15px] text-zinc">Aucun propriétaire à ce nom. Créez-le ci-dessous.</li> : trouves.map((o) => (
                  <li key={o.mandatId} role="option" aria-selected={o.mandatId === choisi}>
                    <button type="button" onClick={() => { setChoisi(o.mandatId); setQ(""); }}
                      className={`flex min-h-11 w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-zinc-pale focus-visible:bg-zinc-pale ${o.mandatId === choisi ? "bg-email-pale" : ""}`}>
                      <span className="font-semibold">{o.nom}</span><span className="text-sm text-zinc">mandat n° {o.numero}{o.email ? ` · ${o.email}` : ""}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
