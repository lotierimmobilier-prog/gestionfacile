"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { X, Menu as IconeMenu, LogOut, ArrowLeftRight, BarChart3, BookUser, Building2, FolderOpen, Hammer, ListTodo, CreditCard, FileText, KeyRound, Landmark, PanelLeftClose, PanelLeftOpen, ShieldCheck, LayoutDashboard, Receipt, ScrollText, Send, Settings, TrendingUp, UserRound, Users, Wallet } from "lucide-react";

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
/** Les cinq accès du bas, sur téléphone : le quotidien. Le reste se trouve dans le bouton « Menu » du haut. */
const ACCES_FIXES = ["/tableau-de-bord", "/biens", "/locations", "/loyers", "/appels-de-loyer"];

/**
 * Menu principal. Sur téléphone : cinq accès en bas d'écran, le reste dans le bouton « Menu » du haut. Sur ordinateur : un menu à gauche, qu'on replie en icônes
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
  const fixes = ACCES_FIXES.map((h) => entrees.find((e) => e.href === h)).filter((e): e is Entree => Boolean(e));
  return (
    <>
      {/* Téléphone : cinq accès, toujours les mêmes, jamais de défilement. Tout le reste est dans le bouton « Menu » en haut de l'écran. */}
      <nav aria-label="Menu principal" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-filet bg-page px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden">
        {fixes.map(({ href, libelle, court, Icone }) => {
          const actif = actifDe(href);
          return (
            <Link key={href} href={href} aria-current={actif ? "page" : undefined}
              className={`flex min-h-16 flex-col items-center justify-center gap-1 px-0.5 py-2 text-[11px] font-medium leading-none ${actif ? "text-email" : "text-zinc active:text-encre"}`}>
              <span className={`flex h-8 w-12 items-center justify-center rounded-full ${actif ? "bg-email-pale" : ""}`}><Icone className="h-6 w-6" aria-hidden="true" /></span>
              <span className="whitespace-nowrap">{court ?? libelle}</span>
            </Link>
          );
        })}
      </nav>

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

/**
 * Téléphone : le bouton « Menu » du haut d'écran. Il ouvre tout ce qui n'est pas dans les cinq accès du bas, rangé par rubrique en grosses touches,
 * avec le compte et la déconnexion. Se ferme en touchant un lien, la croix ou la touche Échap ; la page dessous ne défile pas pendant ce temps.
 */
export function MenuMobile({ pro = false, compte, deconnecter }: { pro?: boolean; compte: string; deconnecter: () => Promise<void> }) {
  const chemin = usePathname();
  const [ouvert, setOuvert] = useState(false);
  const fermer = useRef<HTMLButtonElement>(null);
  const groupes = [...GROUPES, ...(pro ? [GROUPE_PRO] : []), GROUPE_COMPTE]
    .map((g) => ({ ...g, entrees: g.entrees.filter((e) => !ACCES_FIXES.includes(e.href)) })).filter((g) => g.entrees.length > 0);
  const actifDe = (href: string) => chemin === href || chemin.startsWith(`${href}/`);
  const ailleurs = groupes.some((g) => g.entrees.some((e) => actifDe(e.href)));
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
    <div className="md:hidden">
      <button type="button" onClick={() => setOuvert(true)} aria-haspopup="dialog" aria-expanded={ouvert}
        aria-label="Ouvrir le menu" className={`flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-[15px] font-semibold min-[420px]:px-4 ${ailleurs ? "border-email bg-email-pale text-email" : "border-filet text-encre"}`}>
        <IconeMenu className="h-6 w-6" aria-hidden="true" /><span className="max-[419px]:sr-only">Menu</span>
      </button>
      {ouvert && (
        <div role="dialog" aria-modal="true" aria-label="Menu" className="fixed inset-0 z-30 flex flex-col bg-page">
          <div className="flex items-center justify-between gap-3 border-b border-filet px-5 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
            <div className="min-w-0"><p className="text-xl font-bold">Menu</p><p className="truncate text-sm text-zinc">{compte}</p></div>
            <button type="button" ref={fermer} onClick={() => setOuvert(false)} aria-label="Fermer le menu" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-lave"><X className="h-6 w-6" aria-hidden="true" /></button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            {groupes.map((g) => (
              <section key={g.titre ?? "autres"} className="mt-5">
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
            <form action={deconnecter} className="mt-6">
              <button className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border border-filet text-[15px] font-semibold text-encre active:bg-lave"><LogOut className="h-5 w-5" aria-hidden="true" />Se déconnecter</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
