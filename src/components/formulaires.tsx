"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";
import type { Retour } from "@/lib/actions-compte";
import { Bouton, Message } from "./ui";

function Envoyer({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return <Bouton type="submit" disabled={pending} className="w-full sm:w-auto">{pending ? "Un instant…" : children}</Bouton>;
}

/** Formulaire relié à une action serveur : affiche le message de retour et bloque le double envoi. */
export function Formulaire({ action, envoyer, children, className = "" }: {
  action: (etat: Retour, f: FormData) => Promise<Retour>; envoyer: string; children: ReactNode; className?: string;
}) {
  const [etat, lancer] = useActionState(action, undefined);
  return (
    <form action={lancer} className={`space-y-4 ${className}`} noValidate>
      {children}
      {etat?.erreur && <Message ton="bloquant">{etat.erreur}</Message>}
      {etat?.info && <Message ton="ok">{etat.info}</Message>}
      <Envoyer>{envoyer}</Envoyer>
    </form>
  );
}
