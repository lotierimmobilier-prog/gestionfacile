"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, ArrowLeftRight, BarChart3, BookUser, Building2, FolderOpen, Hammer, ListTodo, CreditCard, FileText, KeyRound, Landmark, PanelLeftClose, PanelLeftOpen, ShieldCheck, LayoutDashboard, Receipt, ScrollText, Send, Settings, TrendingUp, UserRound, Users, Wallet } from "lucide-react";

type Entree = { href: string; libelle: string; Icone: typeof LayoutDashboard; /** Libellé court pour la barre du téléphone. */ court?: string };
type Groupe = { titre: string | null; entrees: Entree[] };

// Le menu est rangé par usage : on retrouve d'un coup d'œil où aller, au lieu de lire douze lignes pareilles.
const GROUPES: Groupe[] = [
  { titre: null, entrees: [{ href: "/tableau-de-bord", libelle: "Accueil", Icone: LayoutDashboard }] },
  { titre: "Patrimoine", entrees: [
    { href: "/biens", libelle: "Biens", Icone: Building2 }, { href: "/locations", libelle: "Locations", Icone: KeyRound },
    { href: "/locataires", libelle: "Locataires", Icone: Users },
  ] },
  { titre: "Argent", entrees: [
    { href: "/loyers", libelle: "Loyers", Icone: Wallet }, { href: "/appels-de-loyer", libelle: "Appels de loyer", court: "Appels", Icone: Send }, { href: "/rapprochement", libelle: "Rapprochement", court: "Rappro.", Icone: ArrowLeftRight },
    { href: "/depenses", libelle: "Dépenses", Icone: Receipt }, { href: "/rentabilite", libelle: "Rentabilité", Icone: TrendingUp }, { href: "/rapports", libelle: "Rapports", Icone: BarChart3 },
  ] },
  { titre: "Au quotidien", entrees: [
    { href: "/taches", libelle: "Tâches", Icone: ListTodo }, { href: "/travaux", libelle: "Travaux", Icone: Hammer },
    { href: "/carnet", libelle: "Carnet d'adresses", court: "Carnet", Icone: BookUser }, { href: "/documents", libelle: "Documents", Icone: FolderOpen },
  ] },
];

// Entrées réservées à l'édition Pro.
const GROUPE_PRO: Groupe = { titre: "Agence", entrees: [
  { href: "/proprietaires", libelle: "Propriétaires", court: "Proprios", Icone: UserRound }, { href: "/mandats", libelle: "Mandats", Icone: ScrollText }, { href: "/crg", libelle: "CRG", Icone: FileText },
  { href: "/banque", libelle: "Banque", Icone: Landmark }, { href: "/assurances", libelle: "GLI", Icone: ShieldCheck },
] };

const GROUPE_COMPTE: Groupe = { titre: "Compte", entrees: [
  { href: "/abonnement", libelle: "Offre", Icone: CreditCard }, { href: "/parametres", libelle: "Paramètres", Icone: Settings },
] };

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
  const groupes = [...GROUPES, ...(pro ? [GROUPE_PRO] : []), GROUPE_COMPTE];
  const entrees = groupes.flatMap((g) => g.entrees);
  const actifDe = (href: string) => chemin === href || chemin.startsWith(`${href}/`);
  // Téléphone : la barre défile par pages de cinq touches ; les flèches n'apparaissent que s'il y a une suite de ce côté.
  const barre = useRef<HTMLElement>(null);
  const [fleches, setFleches] = useState({ gauche: false, droite: true });
  const majFleches = () => {
    const b = barre.current; if (!b) return;
    setFleches({ gauche: b.scrollLeft > 8, droite: b.scrollLeft + b.clientWidth < b.scrollWidth - 8 });
  };
  const defiler = (sens: 1 | -1) => barre.current?.scrollBy({ left: sens * barre.current.clientWidth * 0.8, behavior: "smooth" });
  // La page courante est ramenée au centre de la barre, à chaque changement de page.
  useEffect(() => {
    const b = barre.current; if (!b) return;
    const actif = b.querySelector<HTMLElement>("[aria-current=page]");
    if (actif) b.scrollTo({ left: Math.max(0, actif.offsetLeft - (b.clientWidth - actif.offsetWidth) / 2), behavior: "auto" });
    majFleches();
  }, [chemin]);
  return (
    <>
      {/* Téléphone : une barre en bas, qui défile par « pages » de cinq touches : elle s'arrête toujours pile sur une touche entière (jamais coupée en deux),
          un fondu et une flèche montrent qu'il y a une suite, et la page courante est recentrée toute seule. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-filet bg-page pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden">
        <nav ref={barre} aria-label="Menu principal" onScroll={majFleches}
          className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {entrees.map(({ href, libelle, court, Icone }) => {
            const actif = actifDe(href);
            return (
              <Link key={href} href={href} aria-current={actif ? "page" : undefined}
                className={`flex min-h-16 w-1/5 shrink-0 snap-start flex-col items-center justify-center gap-1 px-0.5 py-2 text-[11px] font-medium leading-none ${actif ? "text-email" : "text-zinc active:text-encre"}`}>
                <span className={`flex h-8 w-12 items-center justify-center rounded-full ${actif ? "bg-email-pale" : ""}`}><Icone className="h-6 w-6" aria-hidden="true" /></span>
                <span className="whitespace-nowrap">{court ?? libelle}</span>
              </Link>
            );
          })}
        </nav>
        {fleches.gauche && <button type="button" onClick={() => defiler(-1)} aria-label="Menu : touches précédentes" className="absolute inset-y-0 left-0 flex w-7 items-center justify-start bg-gradient-to-r from-page via-page/90 to-transparent pl-1 text-email"><ChevronLeft className="h-6 w-6" aria-hidden="true" /></button>}
        {fleches.droite && <button type="button" onClick={() => defiler(1)} aria-label="Menu : touches suivantes" className="absolute inset-y-0 right-0 flex w-7 items-center justify-end bg-gradient-to-l from-page via-page/90 to-transparent pr-1 text-email"><ChevronRight className="h-6 w-6" aria-hidden="true" /></button>}
      </div>

      {/* Ordinateur : une colonne blanche, des titres de rubrique discrets, une barre de couleur sur la page courante. */}
      <aside className={`sticky top-6 mt-8 hidden max-h-[calc(100vh-3rem)] shrink-0 self-start overflow-y-auto rounded-(--radius-carte) border border-filet bg-page md:mt-10 md:block ${replie ? "w-16" : "w-60"}`}>
        <nav aria-label="Menu principal" className="py-2">
          {groupes.map((g, i) => (
            <div key={g.titre ?? "accueil"} className={i > 0 ? "mt-1 border-t border-filet pt-1" : ""}>
              {g.titre && !replie && <p className="px-5 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc/80">{g.titre}</p>}
              <ul>
                {g.entrees.map(({ href, libelle, Icone }) => {
                  const actif = actifDe(href);
                  return (
                    <li key={href}>
                      <Link href={href} aria-current={actif ? "page" : undefined} title={replie ? libelle : undefined}
                        className={`relative flex items-center gap-3 py-2.5 text-[15px] outline-none transition-colors focus-visible:bg-zinc-pale focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-email ${replie ? "justify-center px-0" : "px-5"} ${
                          actif ? "bg-email-pale/60 font-semibold text-encre" : "text-zinc hover:bg-lave hover:text-encre"}`}>
                        {actif && <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-full bg-email" />}
                        <Icone className={`h-[18px] w-[18px] shrink-0 ${actif ? "text-email" : ""}`} strokeWidth={1.75} aria-hidden="true" />
                        <span className={replie ? "sr-only" : ""}>{libelle}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <button type="button" onClick={basculer} aria-expanded={!replie} aria-label={replie ? "Déplier le menu" : "Replier le menu"} title={replie ? "Déplier le menu" : "Replier le menu"}
          className={`flex w-full items-center gap-3 border-t border-filet py-3 text-sm text-zinc outline-none hover:bg-lave hover:text-encre focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-email ${replie ? "justify-center px-0" : "px-5"}`}>
          {replie ? <PanelLeftOpen className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" /> : <><PanelLeftClose className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />Replier</>}
        </button>
      </aside>
    </>
  );
}
