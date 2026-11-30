"use client";

import { useState } from "react";
import { Champ, classeSaisie } from "@/components/ui";
import { moisPrecedent } from "@/lib/reprise-historique";

/**
 * Dans « Ajouter une location » : option « Reprise d'un bail en cours ». Sans elle, tous les loyers depuis la date d'entrée sont appelés (comportement habituel).
 * Avec elle, les loyers jusqu'au mois choisi ne sont pas appelés : ils ne comptent ni en retard, ni en encaissements, ni dans aucun rapport.
 */
export function ChampsRepriseBail({ aujourdhui }: { aujourdhui: string }) {
  const [actif, setActif] = useState(false);
  return (
    <fieldset className="space-y-4">
      <legend className="text-xl font-bold">Reprise d'un bail en cours</legend>
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" name="reprise" checked={actif} onChange={(e) => setActif(e.target.checked)} className="mt-1 h-5 w-5 accent-(--color-email)" />
        <span>Ce bail est déjà en cours : les loyers anciens ont été réglés avant que je le gère dans Quittancio. Ne pas les appeler.</span>
      </label>
      {actif && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ libelle="Locataire à jour jusqu'au (mois)" aide="Le dernier mois dont le loyer est réglé. Les loyers jusqu'à ce mois inclus ne sont pas appelés ; le suivant est le premier à apparaître.">
            <input type="month" name="reprise_mois" required defaultValue={moisPrecedent(aujourdhui)} max={aujourdhui.slice(0, 7)} className={classeSaisie} />
          </Champ>
          <Champ libelle="Solde dû à la reprise (€)" aide="0 si le locataire ne doit rien à cette date. Un montant positif est une dette du locataire ; un montant négatif (par exemple -120) est une avance, déduite des prochains loyers.">
            <input name="reprise_solde" defaultValue="0" autoComplete="off" className={classeSaisie} />
          </Champ>
        </div>
      )}
    </fieldset>
  );
}
