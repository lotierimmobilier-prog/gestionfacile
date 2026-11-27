import Link from "next/link";
import { cloneElement, useId, type ComponentProps, type ReactElement, type ReactNode } from "react";

const base = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold transition-colors disabled:opacity-50";
const tons = {
  plein: "bg-marque text-white hover:bg-marque-fonce",
  contour: "border border-trait bg-surface text-encre hover:bg-creux",
  discret: "text-marque underline-offset-4 hover:underline",
};
type Ton = keyof typeof tons;

export function Bouton({ ton = "plein", className = "", ...props }: ComponentProps<"button"> & { ton?: Ton }) {
  return <button className={`${base} ${tons[ton]} ${className}`} {...props} />;
}
export function LienBouton({ ton = "plein", className = "", ...props }: ComponentProps<typeof Link> & { ton?: Ton }) {
  return <Link className={`${base} ${tons[ton]} ${className}`} {...props} />;
}

export function Carte({ className = "", ...props }: ComponentProps<"section">) {
  return <section className={`rounded-2xl border border-trait bg-surface p-5 sm:p-6 ${className}`} {...props} />;
}

/** Champ de formulaire : libellé visible, aide (?) à côté du libellé, erreur éventuelle.
    L'aide reste hors du <label> : elle ne se mêle pas au nom lu par les lecteurs d'écran. */
export function Champ({ libelle, aide, erreur, children }: {
  libelle: string; aide?: string; erreur?: string; children: ReactElement<{ id?: string; "aria-describedby"?: string }>;
}) {
  const id = useId();
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2">
        <label htmlFor={id} className="text-sm font-medium">{libelle}</label>
        {aide && (
          <details className="relative">
            <summary title="Afficher l'aide"
              className="flex h-5 w-5 cursor-pointer list-none items-center justify-center rounded-full border border-trait text-xs text-discret hover:bg-creux">
              <span aria-hidden="true">?</span><span className="sr-only">Aide</span>
            </summary>
            <p id={`${id}-aide`} className="absolute left-0 top-7 z-10 w-64 rounded-xl border border-trait bg-surface p-3 text-sm text-discret shadow-lg">{aide}</p>
          </details>
        )}
      </div>
      {cloneElement(children, { id, "aria-describedby": aide ? `${id}-aide` : undefined })}
      {erreur && <p className="mt-1 text-sm text-bloquant">{erreur}</p>}
    </div>
  );
}
export const classeSaisie =
  "block min-h-11 w-full rounded-xl border border-trait bg-surface px-3 text-[15px] placeholder:text-discret/70 focus:border-marque";

const pastilles = {
  neutre: "bg-creux text-encre", ok: "bg-ok-pale text-ok", alerte: "bg-alerte-pale text-alerte",
  bloquant: "bg-bloquant-pale text-bloquant", marque: "bg-marque-pale text-marque",
};
export function Pastille({ ton = "neutre", children }: { ton?: keyof typeof pastilles; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${pastilles[ton]}`}>{children}</span>;
}

export function Message({ ton, children }: { ton: "ok" | "alerte" | "bloquant"; children: ReactNode }) {
  return <p role={ton === "bloquant" ? "alert" : "status"} className={`rounded-xl px-4 py-3 text-sm ${pastilles[ton]}`}>{children}</p>;
}

/** État vide illustré : dit ce que la page contiendra et propose la première action. */
export function EtatVide({ titre, texte, children }: { titre: string; texte: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-trait bg-surface px-6 py-10 text-center">
      <svg viewBox="0 0 120 80" className="mx-auto mb-4 h-20 w-28" aria-hidden="true">
        <rect x="18" y="30" width="84" height="44" rx="4" fill="var(--color-marque-pale)" />
        <path d="M12 34 60 6l48 28" fill="none" stroke="var(--color-marque)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="52" y="48" width="16" height="26" rx="2" fill="var(--color-marque)" />
        <rect x="28" y="42" width="14" height="12" rx="2" fill="var(--color-surface)" />
        <rect x="78" y="42" width="14" height="12" rx="2" fill="var(--color-surface)" />
        <path d="M8 74h104" stroke="var(--color-or)" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <h2 className="text-lg font-semibold">{titre}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-discret">{texte}</p>
      {children && <div className="mt-5 flex justify-center">{children}</div>}
    </div>
  );
}
