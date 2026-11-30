"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { X, Menu as IconeMenu, ArrowLeftRight, BarChart3, BookUser, Building2, FolderOpen, Hammer, ListTodo, CreditCard, FileText, KeyRound, Landmark, PanelLeftClose, PanelLeftOpen, ShieldCheck, LayoutDashboard, Receipt, ScrollText, Send, Settings, TrendingUp, UserRound, Users, Wallet } from "lucide-react";

type Entree = { href: string; libelle: string; Icone: typeof LayoutDashboard };
type Groupe = { titre: string | null; entrees: Entree[] };

// Le menu est rangé par usage : on retrouve d'un coup d'œil où aller, au lieu de lire douze lignes pareilles.
const GROUPES: Groupe[] = [
  { titre: null, entrees: [{ href: "/tableau-de-bord", libelle: "Accueil", Icone: LayoutDashboard }] },
  { titre: "Patrimoine", entrees: [
    { href: "/biens", libelle: "Biens", Icone: Building2 }, { href: "/locations", libelle: "Locations", Icone: KeyRound },
    { href: "/locataires", libelle: "Locataires", Icone: Users },
  ] },
  { titre: "Argent", entrees: [
    { href: "/loyers", libelle: "Loyers", Icone: Wallet }, { href: "/appels-de-loyer", libelle: "Appels de loyer", Icone: Send }, { href: "/rapprochement", libelle: "Rapprochement", Icone: ArrowLeftRight },
    { href: "/depenses", libelle: "Dépenses", Icone: Receipt }, { href: "/rentabilite", libelle: "Rentabilité", Icone: TrendingUp }, { href: "/rapports", libelle: "Rapports", Icone: BarChart3 },
  ] },
  { titre: "Au quotidien", entrees: [
    { href: "/taches", libelle: "Tâches", Icone: ListTodo }, { href: "/travaux", libelle: "Travaux", Icone: Hammer },
    { href: "/carnet", libelle: "Carnet d'adresses", Icone: BookUser }, { href: "/documents", libelle: "Documents", Icone: FolderOpen },
  ] },
];

// Entrées réservées à l'édition Pro.
const GROUPE_PRO: Groupe = { titre: "Agence", entrees: [
  { href: "/proprietaires", libelle: "Propriétaires", Icone: UserRound }, { href: "/mandats", libelle: "Mandats", Icone: ScrollText }, { href: "/crg", libelle: "CRG", Icone: FileText },
  { href: "/banque", libelle: "Banque", Icone: Landmark }, { href: "/assurances", libelle: "GLI", Icone: ShieldCheck },
] };

const GROUPE_COMPTE: Groupe = { titre: "Compte", entrees: [
  { href: "/abonnement", libelle: "Offre", Icone: CreditCard }, { href: "/parametres", libelle: "Paramètres", Icone: Settings },
] };

const CLE_MENU = "quittancio_menu_replie";
/** Les quatre accès toujours visibles sur téléphone. */
const ACCES_RAPIDES = ["/tableau-de-bord", "/loyers", "/locations", "/biens"];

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
  // Téléphone : les accès fixes (le quotidien), le reste dans « Menu ».
  const principales = ACCES_RAPIDES.map((h) => entrees.find((e) => e.href === h)).filter((e): e is Entree => Boolean(e));
  const ailleurs = !principales.some((e) => actifDe(e.href)) && entrees.some((e) => actifDe(e.href));
  const [ouvert, setOuvert] = useState(false);
  const fermer = useRef<HTMLButtonElement>(null);
  // Le menu se referme quand on change de page ; il se ferme à la touche Échap ; la page dessous ne défile pas pendant qu'il est ouvert.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setOuvert(false); }, [chemin]);
  useEffect(() => {
    if (!ouvert) return;
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("keydown", touche);
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    fermer.current?.focus();
    return () => { document.removeEventListener("keydown", touche); document.body.style.overflow = avant; };
  }, [ouvert]);
  return (
    <>
      {/* Téléphone : quatre accès fixes pour l'essentiel, et « Menu » qui ouvre tout le reste, rangé par rubrique, en grosses touches. Plus de barre à faire défiler. */}
      <nav aria-label="Menu principal" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-filet bg-page px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden">
        {principales.map(({ href, libelle, Icone }) => {
          const actif = actifDe(href);
          return (
            <Link key={href} href={href} aria-current={actif ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-2 text-[11px] font-medium ${actif ? "text-email" : "text-zinc hover:text-encre"}`}>
              <Icone className="h-6 w-6" aria-hidden="true" />
              {libelle}
            </Link>
          );
        })}
        <button type="button" onClick={() => setOuvert(true)} aria-haspopup="dialog" aria-expanded={ouvert}
          className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-2 text-[11px] font-medium ${ailleurs ? "text-email" : "text-zinc hover:text-encre"}`}>
          <IconeMenu className="h-6 w-6" aria-hidden="true" />
          Menu
        </button>
      </nav>

      {ouvert && (
        <div role="dialog" aria-modal="true" aria-label="Menu" className="fixed inset-0 z-30 flex flex-col bg-page md:hidden">
          <div className="flex items-center justify-between border-b border-filet px-5 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
            <p className="text-xl font-bold">Menu</p>
            <button type="button" ref={fermer} onClick={() => setOuvert(false)} aria-label="Fermer le menu" className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-lave">
              <X className="h-6 w-6" aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            {groupes.filter((g) => g.entrees.length > 0).map((g) => (
              <section key={g.titre ?? "accueil"} className="mt-5">
                {g.titre && <h2 className="px-1 pb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-zinc">{g.titre}</h2>}
                <ul className="grid grid-cols-2 gap-2.5">
                  {g.entrees.map(({ href, libelle, Icone }) => {
                    const actif = actifDe(href);
                    return (
                      <li key={href}>
                        <Link href={href} aria-current={actif ? "page" : undefined}
                          className={`flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 text-[15px] font-medium ${actif ? "border-email bg-email-pale text-email" : "border-filet bg-page text-encre active:bg-lave"}`}>
                          <Icone className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          <span className="min-w-0">{libelle}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}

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
