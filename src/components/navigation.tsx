"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, BarChart3, BookUser, Building2, FolderOpen, Hammer, ListTodo, CreditCard, FileText, KeyRound, Landmark, PanelLeftClose, PanelLeftOpen, ShieldCheck, LayoutDashboard, Receipt, ScrollText, Settings, Wallet } from "lucide-react";

const ENTREES = [
  { href: "/tableau-de-bord", libelle: "Accueil", Icone: LayoutDashboard },
  { href: "/biens", libelle: "Biens", Icone: Building2 },
  { href: "/locations", libelle: "Locations", Icone: KeyRound },
  { href: "/loyers", libelle: "Loyers", Icone: Wallet },
  { href: "/rapprochement", libelle: "Rapprochement", Icone: ArrowLeftRight },
  { href: "/depenses", libelle: "Dépenses", Icone: Receipt },
  { href: "/taches", libelle: "Tâches", Icone: ListTodo },
  { href: "/travaux", libelle: "Travaux", Icone: Hammer },
  { href: "/carnet", libelle: "Carnet", Icone: BookUser },
  { href: "/documents", libelle: "Documents", Icone: FolderOpen },
  { href: "/rapports", libelle: "Rapports", Icone: BarChart3 },
  { href: "/abonnement", libelle: "Offre", Icone: CreditCard },
  { href: "/parametres", libelle: "Paramètres", Icone: Settings },
];

// Entrées réservées à l'édition Pro, placées avant « Offre ».
const ENTREES_PRO = [
  { href: "/mandats", libelle: "Mandats", Icone: ScrollText },
  { href: "/crg", libelle: "CRG", Icone: FileText },
  { href: "/banque", libelle: "Banque", Icone: Landmark },
  { href: "/assurances", libelle: "GLI", Icone: ShieldCheck },
];

const CLE_MENU = "quittancio_menu_replie";

/**
 * Menu principal. Sur téléphone : une barre en bas d'écran. Sur ordinateur : un menu à gauche, qu'on replie en icônes
 * (le choix est retenu sur cet appareil ; sans mémoire du navigateur, il reste déplié).
 */
export function Navigation({ pro = false }: { pro?: boolean }) {
  const chemin = usePathname();
  const [replie, setReplie] = useState(false);
  // Lecture du choix mémorisé après l'affichage : la mémoire du navigateur n'existe pas côté serveur.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { try { if (localStorage.getItem(CLE_MENU) === "1") setReplie(true); } catch { /* mémoire indisponible : menu déplié */ } }, []);
  const basculer = () => setReplie((v) => { const n = !v; try { localStorage.setItem(CLE_MENU, n ? "1" : "0"); } catch { /* sans effet */ } return n; });
  const entrees = pro ? [...ENTREES.slice(0, 11), ...ENTREES_PRO, ...ENTREES.slice(11)] : ENTREES;
  return (
    <>
      <nav aria-label="Menu principal" className="fixed inset-x-0 bottom-0 z-20 flex overflow-x-auto border-t border-filet bg-page px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:hidden">
        {entrees.map(({ href, libelle, Icone }) => {
          const actif = chemin.startsWith(href);
          return (
            <Link key={href} href={href} aria-current={actif ? "page" : undefined}
              className={`flex min-w-[4.4rem] flex-1 flex-col items-center gap-0.5 rounded-2xl px-1 py-2 text-[11px] font-medium ${actif ? "text-email" : "text-zinc hover:text-encre"}`}>
              <Icone className="h-5 w-5" aria-hidden="true" />
              {libelle}
            </Link>
          );
        })}
      </nav>

      <aside className={`sticky top-6 hidden max-h-[calc(100vh-3rem)] shrink-0 self-start overflow-y-auto pt-8 md:block md:pt-10 ${replie ? "w-14" : "w-56"}`}>
        <nav aria-label="Menu principal" className="flex flex-col gap-1">
          {entrees.map(({ href, libelle, Icone }) => {
            const actif = chemin.startsWith(href);
            return (
              <Link key={href} href={href} aria-current={actif ? "page" : undefined} title={replie ? libelle : undefined}
                className={`flex items-center gap-3 rounded-full py-2.5 text-[15px] ${replie ? "justify-center px-0" : "px-4"} ${actif ? "bg-email-pale font-semibold text-email" : "text-zinc hover:bg-zinc-pale hover:text-encre"}`}>
                <Icone className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span className={replie ? "sr-only" : ""}>{libelle}</span>
              </Link>
            );
          })}
        </nav>
        <button type="button" onClick={basculer} aria-expanded={!replie} aria-label={replie ? "Déplier le menu" : "Replier le menu"} title={replie ? "Déplier le menu" : "Replier le menu"}
          className={`mt-4 flex w-full items-center gap-3 rounded-full py-2.5 text-[15px] text-zinc hover:bg-zinc-pale hover:text-encre ${replie ? "justify-center px-0" : "px-4"}`}>
          {replie ? <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" /> : <><PanelLeftClose className="h-[18px] w-[18px]" aria-hidden="true" />Replier le menu</>}
        </button>
      </aside>
    </>
  );
}
