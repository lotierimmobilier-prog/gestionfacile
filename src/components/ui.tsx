import Link from "next/link";
import { cloneElement, useId, type ComponentProps, type ReactElement, type ReactNode } from "react";

const base = "text-[15px] font-semibold disabled:opacity-50";
const bloc = "inline-flex min-h-11 items-center justify-center rounded-[5px] px-4";
const tons = {
  plein: `${bloc} bg-email text-white hover:bg-email-fonce`,
  contour: `${bloc} border border-encre text-encre hover:bg-zinc-pale`,
  discret: "text-email underline underline-offset-4 hover:text-email-fonce",
};
type Ton = keyof typeof tons;

export function Bouton({ ton = "plein", className = "", ...props }: ComponentProps<"button"> & { ton?: Ton }) {
  return <button className={`${base} ${tons[ton]} ${className}`} {...props} />;
}
export function LienBouton({ ton = "plein", className = "", ...props }: ComponentProps<typeof Link> & { ton?: Ton }) {
  return <Link className={`${base} ${tons[ton]} ${className}`} {...props} />;
}

/** Plaque de numéro en émail : désigne un logement. Vide, elle figure une place libre de l'offre. */
export function Plaque({ numero, libre = false, taille = "m" }: { numero?: string; libre?: boolean; taille?: "m" | "g" }) {
  const dim = taille === "g" ? "h-16 min-w-20 px-3 text-4xl" : "h-11 min-w-14 px-2 text-2xl";
  if (libre) {
    return <span className={`etroit inline-flex ${dim} items-center justify-center rounded-[4px] border-2 border-dashed border-filet text-sm font-semibold text-zinc`}>libre</span>;
  }
  return (
    <span aria-hidden="true"
      className={`etroit chiffres inline-flex ${dim} items-center justify-center rounded-[4px] bg-email text-white shadow-[inset_0_0_0_3px_var(--color-email),inset_0_0_0_4.5px_rgba(255,255,255,.85)]`}>
      {numero}
    </span>
  );
}

/** Numéro de voie lu dans l'adresse (« 12 bis rue… » → « 12 bis ») ; sinon le rang du logement. */
export function numeroDePlaque(adresse: string | null, rang: number): string {
  const trouve = adresse?.match(/^\s*(\d{1,4})\s*(bis|ter)?\b/i);
  return trouve ? `${trouve[1]}${trouve[2] ? ` ${trouve[2].toLowerCase()}` : ""}` : String(rang);
}

/** Partie de page : un titre sur un filet, puis le contenu. Pas de cadre. */
export function Partie({ titre, action, children, className = "", id }: {
  titre: string; action?: ReactNode; children: ReactNode; className?: string; id?: string;
}) {
  return (
    <section id={id} className={`scroll-mt-6 ${className}`}>
      <div className="flex items-end justify-between gap-4 border-b-2 border-encre pb-2">
        <h2 className="text-2xl">{titre}</h2>
        {action}
      </div>
      <div className="pt-1">{children}</div>
    </section>
  );
}

/** Champ de formulaire : libellé visible, aide (?) à côté du libellé, erreur éventuelle.
    L'aide reste hors du <label> : elle ne se mêle pas au nom lu par les lecteurs d'écran. */
export function Champ({ libelle, aide, erreur, children }: {
  libelle: string; aide?: string; erreur?: string; children: ReactElement<{ id?: string; "aria-describedby"?: string }>;
}) {
  const id = useId();
  return (
    <div>
      <div className="mb-1 flex items-center gap-2">
        <label htmlFor={id} className="text-[15px] font-semibold">{libelle}</label>
        {aide && (
          <details className="relative">
            <summary title="Afficher l'aide"
              className="flex h-5 w-5 cursor-pointer list-none items-center justify-center rounded-full border border-zinc text-xs font-semibold text-zinc hover:border-email hover:text-email">
              <span aria-hidden="true">?</span><span className="sr-only">Aide</span>
            </summary>
            <p id={`${id}-aide`} className="absolute left-0 top-7 z-10 w-72 border border-encre bg-page p-3 text-sm text-encre">{aide}</p>
          </details>
        )}
      </div>
      {cloneElement(children, { id, "aria-describedby": aide ? `${id}-aide` : undefined })}
      {erreur && <p className="mt-1 text-sm text-tampon">{erreur}</p>}
    </div>
  );
}
export const classeSaisie =
  "block min-h-11 w-full rounded-[5px] border border-zinc bg-page px-3 text-base placeholder:text-zinc/70 focus:border-email";

const etats = {
  neutre: "text-zinc", ok: "text-acquit", alerte: "text-ambre", bloquant: "text-tampon", marque: "text-email",
};
/** État d'une ligne : un mot en couleur précédé d'un carré plein. */
export function Etat({ ton = "neutre", children }: { ton?: keyof typeof etats; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold ${etats[ton]}`}>
      <span aria-hidden="true" className="h-2 w-2 bg-current" />{children}
    </span>
  );
}

const messages = { ok: "bg-acquit-pale text-acquit", alerte: "bg-ambre-pale text-ambre", bloquant: "bg-tampon-pale text-tampon" };
export function Message({ ton, children }: { ton: keyof typeof messages; children: ReactNode }) {
  return <p role={ton === "bloquant" ? "alert" : "status"} className={`px-4 py-3 text-[15px] font-medium ${messages[ton]}`}>{children}</p>;
}
