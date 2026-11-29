"use client";

import { useRef } from "react";
import { changerDeCompte } from "@/lib/actions-equipe";

/** Pour une personne qui appartient à plusieurs comptes : un menu pour passer de l'un à l'autre. */
export function SelecteurCompte({ comptes, actif }: { comptes: { id: string; nom: string }[]; actif: string }) {
  const formulaire = useRef<HTMLFormElement>(null);
  return (
    <form ref={formulaire} action={changerDeCompte}>
      <label className="sr-only" htmlFor="selecteur-compte">Compte ouvert</label>
      <select id="selecteur-compte" name="compte" defaultValue={actif} onChange={() => formulaire.current?.requestSubmit()}
        className="max-w-44 truncate rounded-full border border-filet bg-page px-3 py-1.5 text-sm font-semibold text-encre">
        {comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
      </select>
    </form>
  );
}
