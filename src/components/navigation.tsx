"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, CreditCard, LayoutDashboard, Settings } from "lucide-react";

const ENTREES = [
  { href: "/tableau-de-bord", libelle: "Tableau de bord", Icone: LayoutDashboard },
  { href: "/biens", libelle: "Biens", Icone: Building2 },
  { href: "/abonnement", libelle: "Abonnement", Icone: CreditCard },
  { href: "/parametres", libelle: "Paramètres", Icone: Settings },
];

/** Menu principal : une icône et son libellé. En haut sur ordinateur, en bas d'écran sur téléphone. */
export function Navigation() {
  const chemin = usePathname();
  return (
    <nav aria-label="Menu principal"
      className="fixed inset-x-0 bottom-0 z-20 flex border-t border-filet bg-page px-1 pb-1 md:static md:gap-1 md:border-0 md:bg-transparent md:p-0">
      {ENTREES.map(({ href, libelle, Icone }) => {
        const actif = chemin.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={actif ? "page" : undefined}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-2xl px-1 py-2 text-[11px] font-medium md:flex-none md:flex-row md:gap-2 md:rounded-full md:px-4 md:py-2.5 md:text-[15px] ${
              actif ? "text-email md:bg-email-pale md:font-semibold" : "text-zinc hover:text-encre md:hover:bg-zinc-pale"}`}>
            <Icone className="h-5 w-5 md:h-[18px] md:w-[18px]" aria-hidden="true" />
            {libelle}
          </Link>
        );
      })}
    </nav>
  );
}
