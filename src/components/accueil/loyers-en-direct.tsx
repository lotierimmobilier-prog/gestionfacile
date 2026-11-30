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
    <div className="grid grid-cols-1 gap-4" aria-label="Exemple de suivi des loyers">
      <div className="rounded-[18px] border border-filet bg-page p-5 shadow-[0_24px_44px_-28px_rgba(29,58,43,0.5)] sm:p-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-medium">Loyers de novembre</h2>
          <span className="text-[13px] text-zinc">Exemple</span>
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
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[0.85fr_1.15fr]">
        <p role="status" aria-live="polite" className="flex items-center gap-3 rounded-[18px] border border-filet bg-page p-4 shadow-[0_24px_44px_-30px_rgba(29,58,43,0.5)]">
          <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold text-white transition-colors duration-500 ${paye ? "bg-email" : "bg-filet"}`}>{paye ? "✓" : "…"}</span>
          <span className="text-[15px]">
            <span className="block font-semibold">{paye ? "Quittance envoyée" : "En attente du virement"}</span>
            <span className="block text-[13px] text-zinc">Léa R., novembre 2026</span>
          </span>
        </p>
        <div className="rounded-[18px] border border-filet bg-page p-4 shadow-[0_24px_44px_-30px_rgba(29,58,43,0.5)]">
          <h3 className="text-lg font-medium">À faire</h3>
          <ul className="mt-2 space-y-2 text-[15px]">
            <li className="flex gap-2.5"><span aria-hidden="true" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-abricot" /><span>Relancer Sam P.<span className="block text-[13px] text-zinc">12 jours de retard</span></span></li>
            <li className="flex gap-2.5"><span aria-hidden="true" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-abricot" /><span>Attestation d'assurance de Léa R.<span className="block text-[13px] text-zinc">À demander</span></span></li>
          </ul>
        </div>
      </div>
    </div>
  );
}
