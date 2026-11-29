"use client";

import { useRef } from "react";
import { X } from "lucide-react";

/** Bouton « Voir » : le PDF s'affiche dans une fenêtre, sans être téléchargé. Sur téléphone, un lien l'ouvre dans un onglet si l'écran ne l'affiche pas en entier. */
export function VisionneusePdf({ src, nom, className }: { src: string; nom: string; className?: string }) {
  const fenetre = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => fenetre.current?.showModal()} className={className}>Voir<span className="sr-only"> {nom}</span></button>
      <dialog ref={fenetre} aria-label={nom} className="m-auto h-[90vh] w-[min(64rem,95vw)] overflow-hidden rounded-(--radius-carte) bg-page p-0 backdrop:bg-black/50"
        onClick={(e) => { if (e.target === fenetre.current) fenetre.current?.close(); }}>
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-filet px-4 py-3">
            <p className="min-w-0 truncate font-semibold">{nom}</p>
            <div className="flex shrink-0 items-center gap-3 text-[15px]">
              <a href={src} target="_blank" rel="noopener" className="font-semibold text-email underline-offset-4 hover:underline">Ouvrir dans un onglet</a>
              <button type="button" onClick={() => fenetre.current?.close()} aria-label="Fermer" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-zinc-pale"><X className="h-5 w-5" aria-hidden="true" /></button>
            </div>
          </div>
          {/* « lazy » : le fichier ne se charge que lorsque la fenêtre est affichée. */}
          <iframe title={nom} src={src} loading="lazy" className="min-h-0 flex-1 bg-white" />
        </div>
      </dialog>
    </>
  );
}
