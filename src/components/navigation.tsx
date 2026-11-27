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

/** Menu principal : toujours une icône ET son libellé. En bas d'écran sur téléphone, à gauche sur ordinateur. */
export function Navigation() {
  const chemin = usePathname();
  return (
    <nav aria-label="Menu principal"
      className="fixed inset-x-0 bottom-0 z-20 flex border-t border-trait bg-surface md:static md:flex-col md:gap-1 md:border-0 md:bg-transparent">
      {ENTREES.map(({ href, libelle, Icone }) => {
        const actif = chemin.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={actif ? "page" : undefined}
            className={`flex flex-1 flex-col items-center gap-1 px-1 py-2 text-[11px] font-medium md:flex-none md:flex-row md:gap-3 md:rounded-xl md:px-3 md:py-2.5 md:text-[15px] ${
              actif ? "text-marque md:bg-marque-pale" : "text-discret hover:text-encre md:hover:bg-creux"}`}>
            <Icone className="h-5 w-5" aria-hidden="true" />
            {libelle}
          </Link>
        );
      })}
    </nav>
  );
}
