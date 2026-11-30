import Link from "next/link";
import { cloneElement, useId, type ComponentProps, type ReactElement, type ReactNode } from "react";

const base = "font-semibold disabled:opacity-50";
const pilule = "inline-flex min-h-12 items-center justify-center rounded-full px-6 text-[16px]";
const tons = {
  plein: `${pilule} degrade`,
  contour: `${pilule} bg-email-pale text-email hover:bg-[color-mix(in_srgb,var(--color-email)_18%,white)]`,
  discret: "text-[16px] text-email underline-offset-4 hover:underline",
};
type Ton = keyof typeof tons;

export function Bouton({ ton = "plein", className = "", ...props }: ComponentProps<"button"> & { ton?: Ton }) {
  return <button className={`${base} ${tons[ton]} ${className}`} {...props} />;
}
export function LienBouton({ ton = "plein", className = "", ...props }: ComponentProps<typeof Link> & { ton?: Ton }) {
  return <Link className={`${base} ${tons[ton]} ${className}`} {...props} />;
}

/** Le trait de signature du logo. Décoratif : il souligne un titre d'ouverture ou signe un document. */
export function Signature({ className = "" }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 700 120" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={id} x1="0" x2="1">
          <stop offset="0" stopColor="var(--degrade-debut)" /><stop offset=".6" stopColor="var(--color-email)" />
          <stop offset="1" stopColor="color-mix(in srgb, var(--color-email) 70%, white)" />
        </linearGradient>
      </defs>
      <path d="M10 100C120 20 230 10 250 40C262 62 190 112 150 110C120 108 150 70 230 66C300 62 340 60 380 64C470 72 560 52 690 48"
        fill="none" stroke={`url(#${id})`} strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

/** Pastille du logement : son numéro de voie. Vide, elle figure une place libre de l'offre. */
export function Plaque({ numero, libre = false, taille = "m" }: { numero?: string; libre?: boolean; taille?: "m" | "g" }) {
  const dim = taille === "g" ? "h-14 min-w-14 px-3 text-xl rounded-2xl" : "h-12 min-w-12 px-2 text-lg rounded-[14px]";
  if (libre) {
    return <span className={`inline-flex ${dim} items-center justify-center border-2 border-dashed border-filet text-[13px] font-medium text-zinc`}>libre</span>;
  }
  return <span aria-hidden="true" className={`chiffres inline-flex ${dim} items-center justify-center bg-email-pale font-bold text-email`}>{numero}</span>;
}

/** Numéro de voie lu dans l'adresse (« 12 bis rue… » → « 12 bis ») ; sinon le rang du logement. */
export function numeroDePlaque(adresse: string | null, rang: number): string {
  const trouve = adresse?.match(/^\s*(\d{1,4})\s*(bis|ter)?\b/i);
  return trouve ? `${trouve[1]}${trouve[2] ? ` ${trouve[2].toLowerCase()}` : ""}` : String(rang);
}

/** Carte blanche arrondie, posée sur le fond pâle. */
export function Carte({ className = "", ...props }: ComponentProps<"div">) {
  return <div className={`rounded-(--radius-carte) border border-filet bg-page p-5 shadow-[0_18px_36px_-28px_rgba(29,58,43,0.45)] sm:p-7 ${className}`} {...props} />;
}

/** Partie de page : un titre, une action éventuelle, puis le contenu dans une carte. */
export function Partie({ titre, action, children, className = "", id, nue = false }: {
  titre: string; action?: ReactNode; children: ReactNode; className?: string; id?: string; nue?: boolean;
}) {
  return (
    <section id={id} className={`scroll-mt-20 ${className}`}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1 px-1">
        <h2 className="text-[22px] sm:text-[26px]">{titre}</h2>
        {action}
      </div>
      {nue ? children : <Carte>{children}</Carte>}
    </section>
  );
}

/** Partie de page repliée par défaut (<details>) : même carte que Partie, le titre sert de bouton. `id` est sur le <details> lui-même :
    un lien « #id » (ou un lien vers un élément qu'il contient) le déplie, voir OuvrirAncre. `resume` : une pastille d'état à côté du titre. */
export function PartieRepliee({ titre, id, resume, children, className = "" }: {
  titre: string; id?: string; resume?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <details id={id} className={`group scroll-mt-20 rounded-(--radius-carte) border border-filet bg-page shadow-[0_18px_36px_-28px_rgba(29,58,43,0.45)] ${className}`}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-x-4 gap-y-1 px-5 py-4 sm:px-7 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-[22px] sm:text-[26px]">{titre}</h2>
          {resume}
        </span>
        <span aria-hidden className="text-xl text-email transition-transform group-open:rotate-180">⌄</span>
      </summary>
      <div className="px-5 pb-5 sm:px-7 sm:pb-7">{children}</div>
    </details>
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
      <div className="mb-1.5 flex items-center gap-2">
        <label htmlFor={id} className="text-[15px] font-semibold">{libelle}</label>
        {aide && (
          <details className="relative">
            <summary title="Afficher l'aide"
              className="flex h-5 w-5 cursor-pointer list-none items-center justify-center rounded-full bg-email-pale text-xs font-bold text-email hover:bg-email hover:text-white">
              <span aria-hidden="true">?</span><span className="sr-only">Aide</span>
            </summary>
            <p id={`${id}-aide`} className="absolute left-0 top-7 z-10 w-72 rounded-2xl bg-encre p-4 text-sm text-white shadow-xl">{aide}</p>
          </details>
        )}
      </div>
      {cloneElement(children, { id, "aria-describedby": aide ? `${id}-aide` : undefined })}
      {erreur && <p className="mt-1 text-sm text-tampon">{erreur}</p>}
    </div>
  );
}
export const classeSaisie =
  "block min-h-12 w-full rounded-[14px] border border-filet bg-page px-4 text-base placeholder:text-zinc/60 focus:border-email";

const etats = {
  neutre: "bg-zinc-pale text-zinc", ok: "bg-acquit-pale text-acquit", alerte: "bg-ambre-pale text-ambre",
  bloquant: "bg-tampon-pale text-tampon", marque: "bg-email-pale text-email",
};
/** État d'une ligne, en pastille. */
export function Etat({ ton = "neutre", children }: { ton?: keyof typeof etats; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-semibold ${etats[ton]}`}>{children}</span>;
}

const messages = { ok: etats.ok, alerte: etats.alerte, bloquant: etats.bloquant };
export function Message({ ton, children }: { ton: keyof typeof messages; children: ReactNode }) {
  return <p role={ton === "bloquant" ? "alert" : "status"} className={`rounded-2xl px-5 py-3.5 text-[15px] font-medium ${messages[ton]}`}>{children}</p>;
}
