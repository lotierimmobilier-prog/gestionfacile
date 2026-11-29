"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/** Enregistre le service worker (ce qui rend l'application installable). Ne fait rien en développement. */
export function EnregistrerApplication() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch((e) => console.error("[application] service worker non enregistré :", e));
  }, []);
  return null;
}

type EvenementInstallation = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

type Appareil = "installee" | "ios" | "autre" | "inconnu";

function lireAppareil(): Appareil {
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return "installee";
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios ? "ios" : "autre";
}

function suivreAppareil(prevenir: () => void) {
  const mode = window.matchMedia("(display-mode: standalone)");
  mode.addEventListener("change", prevenir);
  window.addEventListener("appinstalled", prevenir);
  return () => { mode.removeEventListener("change", prevenir); window.removeEventListener("appinstalled", prevenir); };
}

/** Explique comment installer l'application sur le téléphone, avec le bouton natif quand le navigateur le permet (Android, Chrome). */
export function InstallerApplication() {
  const [evenement, setEvenement] = useState<EvenementInstallation | null>(null);
  const etat = useSyncExternalStore(suivreAppareil, lireAppareil, (): Appareil => "inconnu");

  useEffect(() => {
    const avant = (e: Event) => { e.preventDefault(); setEvenement(e as EvenementInstallation); };
    window.addEventListener("beforeinstallprompt", avant);
    return () => window.removeEventListener("beforeinstallprompt", avant);
  }, []);

  if (etat === "inconnu") return null;
  if (etat === "installee") return <p className="text-[15px]">L'application est installée sur cet appareil.</p>;
  return (
    <div className="space-y-3 text-[15px]">
      {evenement ? (
        <button type="button" onClick={async () => { await evenement.prompt(); await evenement.userChoice; setEvenement(null); }}
          className="degrade min-h-12 rounded-full px-6 font-semibold text-white hover:brightness-110">Installer l'application</button>
      ) : etat === "ios" ? (
        <ol className="list-decimal space-y-1 pl-5">
          <li>Ouvrez cette page dans <strong>Safari</strong>.</li>
          <li>Touchez le bouton <strong>Partager</strong> (le carré avec une flèche vers le haut).</li>
          <li>Choisissez <strong>Sur l'écran d'accueil</strong>, puis <strong>Ajouter</strong>.</li>
        </ol>
      ) : (
        <p>Dans le menu de votre navigateur (les trois points), choisissez <strong>Installer l'application</strong> ou <strong>Ajouter à l'écran d'accueil</strong>.</p>
      )}
    </div>
  );
}
