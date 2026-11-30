"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { Formulaire } from "@/components/formulaires";
import { Bouton, Champ, Message, classeSaisie } from "@/components/ui";
import { apercuReprise, declarerLoyersRepris } from "@/lib/actions-reprise-historique";
import { dateLongue } from "@/lib/dates";
import { phrasesRecap } from "@/lib/reprise-historique";

const lendemain = (iso: string) => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) + 1)).toISOString().slice(0, 10);

/**
 * Sur une location déjà créée : « Déclarer les loyers antérieurs à [date] comme réglés avant la gestion ».
 * Étape 1 : le mois et le solde de reprise, puis le récapitulatif de ce qui sera marqué. Étape 2 : la confirmation, qui seule modifie les comptes.
 */
export function DeclarationReprise({ bailId, moisDefaut, moisMax, moisMin, aujourdhui }: { bailId: string; moisDefaut: string; moisMax: string; moisMin: string; aujourdhui: string }) {
  const [etat, lancer, enCours] = useActionState(apercuReprise, undefined);
  function apercu(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const donnees = new FormData(e.currentTarget);
    startTransition(() => lancer(donnees));
  }
  const recap = etat?.recap;
  return (
    <div className="space-y-5">
      <form onSubmit={apercu} noValidate className="space-y-4">
        <input type="hidden" name="bail" value={bailId} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ libelle="Locataire à jour jusqu'au (mois)" aide="Le dernier mois dont le loyer a été réglé avant votre arrivée sur Quittancio. Les loyers jusqu'à ce mois inclus sont déclarés réglés avant la gestion.">
            <input type="month" name="mois" required defaultValue={moisDefaut} min={moisMin} max={moisMax} className={classeSaisie} />
          </Champ>
          <Champ libelle="Solde dû à la reprise (€)" aide="0 si le locataire ne doit rien à cette date. Un montant positif est une dette du locataire (350 : il doit encore 350 €) ; un montant négatif est une avance (-120 : il a payé 120 € d'avance).">
            <input name="solde" defaultValue="0" autoComplete="off" className={classeSaisie} />
          </Champ>
        </div>
        {etat?.erreur && <Message ton="bloquant">{etat.erreur}</Message>}
        <Bouton ton="contour" type="submit" disabled={enCours}>{enCours ? "Un instant…" : "Voir ce qui sera marqué"}</Bouton>
      </form>

      {recap && etat?.mois && (
        <div className="space-y-4 rounded-2xl bg-lave p-5">
          <h4 className="text-lg font-semibold">Récapitulatif avant confirmation</h4>
          <ul className="list-disc space-y-1.5 pl-5 text-[15px]">
            {phrasesRecap(recap, etat.soldeCents ?? 0, aujourdhui).map((p) => <li key={p}>{p}</li>)}
          </ul>
          <Formulaire action={declarerLoyersRepris} envoyer={`Déclarer les loyers antérieurs au ${dateLongue(lendemain(recap.jusquAu))} comme réglés avant la gestion`} className="space-y-4">
            <input type="hidden" name="bail" value={bailId} />
            <input type="hidden" name="mois" value={etat.mois} />
            <input type="hidden" name="solde" value={String((etat.soldeCents ?? 0) / 100).replace(".", ",")} />
            <label className="flex items-start gap-3 text-[15px]">
              <input type="checkbox" name="confirmer" className="mt-1 h-5 w-5 accent-(--color-email)" />
              <span>J'ai lu le récapitulatif et je confirme.</span>
            </label>
          </Formulaire>
        </div>
      )}
    </div>
  );
}
