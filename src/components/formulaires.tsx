"use client";

import { startTransition, useActionState, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import type { Retour } from "@/lib/actions-compte";
import { Bouton, Message } from "./ui";

/** Formulaire relié à une action serveur : affiche le message de retour et bloque le double envoi.
    En cas d'erreur, la saisie est conservée ; elle n'est remise à zéro qu'après un succès. */
export function Formulaire({ action, envoyer, children, className = "" }: {
  action: (etat: Retour, f: FormData) => Promise<Retour>; envoyer: string; children: ReactNode; className?: string;
}) {
  const [etat, lancer, enCours] = useActionState(action, undefined);
  const formulaire = useRef<HTMLFormElement>(null);
  useEffect(() => { if (etat?.info) formulaire.current?.reset(); }, [etat]);

  // Envoi piloté à la main : React vide sinon le formulaire après chaque action, erreur comprise.
  // L'attribut action reste en place pour un navigateur sans JavaScript.
  function envoi(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const donnees = new FormData(e.currentTarget);
    startTransition(() => lancer(donnees));
  }

  return (
    <form ref={formulaire} action={lancer} onSubmit={envoi} className={`space-y-4 ${className}`} noValidate>
      {children}
      {etat?.erreur && <Message ton="bloquant">{etat.erreur}</Message>}
      {etat?.info && <Message ton="ok">{etat.info}</Message>}
      <Bouton type="submit" disabled={enCours} className="w-full sm:w-auto">{enCours ? "Un instant…" : envoyer}</Bouton>
    </form>
  );
}
