"use client";

import { useState, type ChangeEvent } from "react";
import { formaterTaille } from "@/lib/taille";

/**
 * Choix d'un fichier avec contrôle de taille AVANT l'envoi : un fichier trop lourd ne part pas, et le visiteur le
 * sait tout de suite, au lieu d'attendre le refus du serveur. Le serveur contrôle toujours, lui aussi.
 */
export function ChampFichier({ nom, libelle, accept, maxOctets, className = "" }: { nom: string; libelle: string; accept: string; maxOctets: number; className?: string }) {
  const [erreur, setErreur] = useState<string | null>(null);
  function change(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f && f.size > maxOctets) { setErreur(`Ce fichier (${formaterTaille(f.size)}) dépasse la limite de ${formaterTaille(maxOctets)}. Choisissez un fichier plus léger.`); e.target.value = ""; }
    else setErreur(null);
  }
  return (
    <label className="block text-[15px] font-semibold">{libelle}
      <input name={nom} type="file" required accept={accept} onChange={change} aria-describedby={erreur ? `${nom}-erreur` : undefined} className={`${className} mt-1 block cursor-pointer py-2.5`} />
      {erreur && <span id={`${nom}-erreur`} role="alert" className="mt-1 block text-sm font-normal text-tampon">{erreur}</span>}
    </label>
  );
}
