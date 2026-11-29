"use client";

import { useEffect, useState } from "react";

type Etat = "attente" | "paye" | "retard";
const PILULE: Record<Etat, { classe: string; texte: string }> = {
  paye: { classe: "bg-[#e2f5ea] text-[#0f7a3d]", texte: "Payé" },
  attente: { classe: "bg-zinc-pale text-zinc", texte: "En attente" },
  retard: { classe: "bg-[#fde8e6] text-[#b4281d]", texte: "En retard" },
};
const LIGNES = [
  { nom: "Camille D.", lieu: "Studio, rue des Lilas", montant: "650,00 €", etat: "paye" as Etat },
  { nom: "Léa R.", lieu: "T2, avenue de la Gare", montant: "480,00 €", etat: "attente" as Etat },
  { nom: "Sam P.", lieu: "T3, boulevard Foch", montant: "720,00 €", etat: "retard" as Etat },
];

/** Un exemple vivant du suivi : le loyer en attente passe à « payé » et la quittance part. Sans animation : l'état final, fixe. */
export function LoyersEnDirect() {
  const [paye, setPaye] = useState(true);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let a: ReturnType<typeof setTimeout>, b: ReturnType<typeof setTimeout>;
    const cycle = () => { setPaye(false); a = setTimeout(() => setPaye(true), 2400); b = setTimeout(cycle, 8400); };
    cycle();
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  return (
    <div className="relative rounded-2xl border border-filet bg-page p-5 shadow-[0_30px_60px_-30px_rgba(1,19,49,0.35)] sm:p-6" aria-label="Exemple de suivi des loyers">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">Loyers de novembre</h2>
        <span className="text-[12px] font-medium uppercase tracking-[0.08em] text-zinc">Exemple</span>
      </div>
      <ul className="mt-3">
        {LIGNES.map((l, i) => {
          const etat: Etat = i === 1 ? (paye ? "paye" : "attente") : l.etat;
          return (
            <li key={l.nom} className="flex items-center gap-3 border-t border-filet py-3.5">
              <span className="min-w-0 flex-1"><span className="block font-semibold">{l.nom}</span><span className="block truncate text-[13px] text-zinc">{l.lieu}</span></span>
              <span className="chiffres font-semibold">{l.montant}</span>
              <span className={`min-w-[5.6rem] rounded-full px-3 py-1 text-center text-[13px] font-semibold transition-colors duration-500 ${PILULE[etat].classe}`}>{PILULE[etat].texte}</span>
            </li>
          );
        })}
      </ul>
      <p role="status" aria-live="polite" className={`mt-1 flex items-center gap-2.5 rounded-xl bg-encre px-4 py-3 text-[14px] text-white transition-all duration-500 ${paye ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`}>
        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[#46d17f]" />Virement reçu. Quittance envoyée à Léa R.
      </p>
    </div>
  );
}
