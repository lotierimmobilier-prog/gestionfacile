"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, CreditCard, Files, Gauge, KeyRound, LineChart, Users } from "lucide-react";

const RACCOURCIS = [
  { href: "/admin#comptes", libelle: "Comptes et offres", Icone: Users },
  { href: "/admin#offre-gratuite", libelle: "Offre gratuite", Icone: Gauge },
  { href: "/admin#options-pro", libelle: "Options Pro : suppléments", Icone: CreditCard },
  { href: "/admin#services", libelle: "Clés API (Stripe, DocuSeal)", Icone: KeyRound },
  { href: "/admin#indices", libelle: "Indices IRL et ILC", Icone: LineChart },
  { href: "/admin#stockage", libelle: "Espace de documents", Icone: Files },
  { href: "/abonnement", libelle: "Barème des offres", Icone: CreditCard },
];

/** Pour l'administrateur de la plateforme : un menu de raccourcis vers les rubriques de l'administration, depuis n'importe quelle page. */
export function MenuAdmin() {
  const [ouvert, setOuvert] = useState(false);
  const racine = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e: MouseEvent) => { if (!racine.current?.contains(e.target as Node)) setOuvert(false); };
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", dehors); document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", dehors); document.removeEventListener("keydown", echap); };
  }, [ouvert]);
  return (
    <div ref={racine} className="relative">
      <button type="button" onClick={() => setOuvert((v) => !v)} aria-expanded={ouvert} aria-haspopup="menu"
        className="flex items-center gap-1 font-semibold text-email underline-offset-4 hover:underline">
        Administration<ChevronDown className={`h-4 w-4 transition-transform ${ouvert ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {ouvert && (
        <ul role="menu" className="absolute right-0 top-full z-30 mt-2 w-64 overflow-hidden rounded-(--radius-carte) border border-filet bg-page py-1 shadow-lg">
          {RACCOURCIS.map(({ href, libelle, Icone }) => (
            <li key={href} role="none">
              <Link role="menuitem" href={href} onClick={() => setOuvert(false)} className="flex items-center gap-3 px-4 py-2.5 text-[15px] text-encre hover:bg-lave">
                <Icone className="h-[18px] w-[18px] text-zinc" strokeWidth={1.75} aria-hidden="true" />{libelle}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
