"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

type Chapitre = { titre: string; texte: string; ecran: ReactNode };

/**
 * Trois chapitres et un téléphone qui change d'écran. Le défilement est automatique et s'arrête dès qu'on touche, survole ou clique ;
 * il n'existe pas si l'on réduit les animations. Les trois textes restent lisibles en permanence pour les lecteurs d'écran.
 */
export function Chapitres({ chapitres }: { chapitres: Chapitre[] }) {
  const [actif, setActif] = useState(0);
  const [pause, setPause] = useState(false);
  const reduit = useRef(false);
  useEffect(() => { reduit.current = matchMedia("(prefers-reduced-motion: reduce)").matches; }, []);
  useEffect(() => {
    if (pause || reduit.current) return;
    const t = setTimeout(() => setActif((a) => (a + 1) % chapitres.length), 5200);
    return () => clearTimeout(t);
  }, [actif, pause, chapitres.length]);
  return (
    <div className="grid items-center gap-10 lg:grid-cols-[1fr_340px] lg:gap-16" onMouseEnter={() => setPause(true)} onMouseLeave={() => setPause(false)} onFocus={() => setPause(true)} onBlur={() => setPause(false)}>
      <div>
        {chapitres.map((c, i) => (
          <button key={c.titre} type="button" onClick={() => { setActif(i); setPause(true); }} aria-current={i === actif}
            className={`block w-full border-l-[3px] py-4 pl-5 text-left transition-colors ${i === actif ? "border-email text-encre" : "border-filet text-zinc hover:text-encre"}`}>
            <span className="block text-[28px] font-bold leading-[1.05] tracking-[-0.025em] sm:text-[40px]">{c.titre}</span>
            <span className={`mt-2 block max-w-md overflow-hidden text-[17px] text-zinc transition-all duration-500 ${i === actif ? "max-h-32 opacity-100" : "max-h-0 opacity-0 lg:max-h-0"}`}>{c.texte}</span>
          </button>
        ))}
      </div>
      <div className="mx-auto w-full max-w-[340px]" aria-hidden="true">
        <div className="relative aspect-[9/18] rounded-[38px] bg-encre p-2.5 shadow-[0_40px_70px_-30px_rgba(29,58,43,0.55)]">
          <div className="relative h-full overflow-hidden rounded-[30px] bg-lave">
            {chapitres.map((c, i) => (
              <div key={c.titre} className={`absolute inset-0 px-5 pb-5 pt-8 transition-all duration-700 ${i === actif ? "translate-y-0 scale-100 opacity-100" : "translate-y-6 scale-[0.98] opacity-0"}`}>{c.ecran}</div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
