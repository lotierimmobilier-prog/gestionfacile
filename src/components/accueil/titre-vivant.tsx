"use client";

import { useRef } from "react";

/**
 * Le titre d'ouverture : le mot mis en valeur s'allège sous le curseur, lettre après lettre (police variable). Sans pointeur
 * (téléphone, clavier) ou si l'on réduit les animations, rien ne bouge : le titre reste lisible et complet.
 */
export function TitreVivant({ debut, mot }: { debut: string; mot: string }) {
  const zone = useRef<HTMLHeadingElement>(null);
  const mots = mot.split(" ");
  const regler = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    zone.current?.querySelectorAll<HTMLElement>("[data-l]").forEach((s) => {
      const r = s.getBoundingClientRect();
      const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
      s.style.fontWeight = String(Math.round(800 - Math.max(0, 1 - d / 150) * 480));
    });
  };
  const rendre = () => zone.current?.querySelectorAll<HTMLElement>("[data-l]").forEach((s) => { s.style.fontWeight = ""; });
  return (
    <h1 ref={zone} onPointerMove={regler} onPointerLeave={rendre} style={{ fontWeight: 300 }} className="text-balance text-[42px] leading-[1.02] tracking-[-0.035em] sm:text-[64px] lg:text-[76px]">
      {debut}{" "}
      <span style={{ fontWeight: 800 }}>
        {mots.map((m, i) => (
          <span key={i}>
            <span className="inline-block whitespace-nowrap">{[...m].map((c, j) => <span key={j} data-l className="inline-block transition-[font-weight] duration-150">{c}</span>)}</span>
            {i < mots.length - 1 ? " " : ""}
          </span>
        ))}
      </span>
    </h1>
  );
}
