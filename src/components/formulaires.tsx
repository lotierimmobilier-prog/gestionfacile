"use client";

import { startTransition, useActionState, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import type { Retour } from "@/lib/actions-compte";
import { Bouton, Message } from "./ui";

/** Formulaire relié à une action serveur : affiche le message de retour et bloque le double envoi.
    En cas d'erreur, la saisie est conservée ; elle n'est remise à zéro qu'après un succès. */
export function Formulaire({ action, envoyer, children, className = "", auto = false }: {
  action: (etat: Retour, f: FormData) => Promise<Retour>; envoyer: string; children: ReactNode; className?: string;
  /** Réglages : chaque modification est enregistrée toute seule dès qu'on quitte le champ (case, liste, texte). Le bouton reste pour qui n'a pas JavaScript. */
  auto?: boolean;
}) {
  // Un réglage enregistré tout seul ne doit jamais faire tomber la page : si le serveur échoue (par exemple parce que le site a été mis à jour
  // pendant que la page était ouverte), on affiche un message et on garde la saisie. Les formulaires qui redirigent ne sont pas enveloppés.
  const sure = auto
    ? async (e: Retour, f: FormData): Promise<Retour> => { try { return await action(e, f); } catch { return { erreur: "L'enregistrement n'a pas abouti : le site a peut-être été mis à jour pendant que cette page était ouverte. Rechargez la page, puis réessayez. Vos données ne sont pas touchées." }; } }
    : action;
  const [etat, lancer, enCours] = useActionState(sure, undefined);
  const formulaire = useRef<HTMLFormElement>(null);
  // Un formulaire à enregistrement automatique garde ce qui est affiché : on ne le vide jamais.
  useEffect(() => { if (etat?.info && !auto) formulaire.current?.reset(); }, [etat, auto]);
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (minuterie.current) clearTimeout(minuterie.current); }, []);
  // « change » part à la sortie d'un champ texte, tout de suite pour une case ou une liste ; le délai regroupe deux changements rapprochés.
  function modifie() {
    if (!auto) return;
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => { if (formulaire.current) startTransition(() => lancer(new FormData(formulaire.current!))); }, 400);
  }

  // Envoi piloté à la main : React vide sinon le formulaire après chaque action, erreur comprise.
  // L'attribut action reste en place pour un navigateur sans JavaScript.
  function envoi(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const donnees = new FormData(e.currentTarget);
    startTransition(() => lancer(donnees));
  }

  return (
    <form ref={formulaire} action={lancer} onSubmit={envoi} onChange={modifie} className={`space-y-4 ${className}`} noValidate>
      {children}
      {etat?.erreur && <Message ton="bloquant">{etat.erreur}</Message>}
      {auto ? (
        <p role="status" aria-live="polite" className="min-h-6 text-[15px] text-zinc">
          {enCours ? "Enregistrement…" : etat?.info ? <span className="text-acquit">✓ Enregistré. <span className="text-zinc">{etat.info}</span></span> : "Vos modifications s'enregistrent toutes seules."}
        </p>
      ) : etat?.info && <Message ton="ok">{etat.info}</Message>}
      <Bouton type="submit" disabled={enCours} className={auto ? "sr-only" : "w-full sm:w-auto"}>{enCours ? "Un instant…" : envoyer}</Bouton>
    </form>
  );
}
