"use client";

import { useEffect } from "react";

/**
 * Déplie le <details> qui contient la cible d'un lien « #ancre » (à l'arrivée sur la page, puis à chaque clic sur un lien d'ancre),
 * puis amène la cible à l'écran. Les navigateurs ne le font pas tous d'eux-mêmes : sans cela, un lien du tableau de bord
 * vers « #preavis » ou « #depart » arriverait sur une section repliée.
 */
export function OuvrirAncre() {
  useEffect(() => {
    const ouvrir = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id) return;
      const cible = document.getElementById(id);
      const replie = cible?.closest("details");
      if (cible && replie && !replie.open) {
        replie.open = true;
        cible.scrollIntoView();
      }
    };
    // Un second clic sur le même lien ne change pas l'adresse (donc pas de « hashchange ») : on écoute aussi les clics.
    const surClic = (e: MouseEvent) => { if ((e.target as Element | null)?.closest('a[href^="#"]')) setTimeout(ouvrir, 0); };
    ouvrir();
    window.addEventListener("hashchange", ouvrir);
    document.addEventListener("click", surClic);
    return () => { window.removeEventListener("hashchange", ouvrir); document.removeEventListener("click", surClic); };
  }, []);
  return null;
}
