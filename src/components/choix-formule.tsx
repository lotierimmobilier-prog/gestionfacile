"use client";

import { useId, useState } from "react";
import { Formulaire } from "@/components/formulaires";
import { demanderOffre, modifierFormule, payerOffre } from "@/lib/actions-abonnement";
import { logementsMinimumPayant, prixPourLogements, type Palier } from "@/lib/tarifs";

const euros = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",").replace(/,00$/, "")} €`;
const REPERES = [1, 5, 10, 20, 30, 40, 50, 70, 100];

/** Choisir son nombre de logements : le curseur (ou la saisie) donne tout de suite le prix mensuel et annuel TTC de la formule, puis la demande s'enregistre. */
export function ChoixFormule({ plan, nomPlan, paliers, gratuits, initial, libelleBouton, mode = "demande" }: { plan: string; nomPlan: string; paliers: Palier[]; gratuits: number; initial: number; libelleBouton: string; mode?: "demande" | "paiement" | "changement" }) {
  const id = useId();
  // Le sélecteur commence au palier qui suit la limite de l'offre gratuite : proposer moins que le gratuit n'aurait pas de sens.
  const min = logementsMinimumPayant(gratuits);
  const reperes = [min, ...REPERES.filter((r) => (r - min) / (100 - min) >= 0.08)];
  const [n, setN] = useState(Math.min(Math.max(initial, min), 100));
  const illimite = n >= 100;
  const prix = prixPourLogements(paliers, n, gratuits);
  if (prix === null) return null;
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <label htmlFor={id} className="font-semibold">Nombre de logements souhaité</label>
        <input type="number" min={min} max={100000} value={n} onChange={(e) => setN(Math.max(min, Math.min(100000, Number(e.target.value) || min)))} aria-label="Nombre de logements" className="min-h-11 w-28 rounded-full border border-filet bg-page px-4 text-center" />
      </div>
      <input id={id} type="range" min={min} max={100} step={1} value={Math.min(n, 100)} onChange={(e) => setN(Number(e.target.value))} className="mt-3 h-2 w-full cursor-pointer accent-(--color-email)" aria-valuetext={`${n} logements`} />
      <div aria-hidden="true" className="relative mt-1 h-5 text-[12px] text-zinc">
        {reperes.map((r) => <span key={r} className="absolute -translate-x-1/2" style={{ left: `${((r - min) / (100 - min)) * 100}%` }}>{r === 100 ? "100+" : r}</span>)}
      </div>
      <p className="mt-4" aria-live="polite">
        <span className="chiffres text-3xl font-bold tracking-tight">{prix === 0 ? "Gratuit" : `${euros(prix)} par mois`}</span>
        <span className="block text-[15px] text-zinc">{illimite ? "Logements illimités" : `${n} logement${n > 1 ? "s" : ""}`}{prix > 0 ? `, soit ${euros(prix * 12)} par an, TTC` : ""}. Sans durée d'engagement.</span>
      </p>
      <Formulaire action={mode === "paiement" ? payerOffre : mode === "changement" ? modifierFormule : demanderOffre} envoyer={libelleBouton} className="mt-4">
        <input type="hidden" name="plan" value={plan} /><input type="hidden" name="lots" value={n} />
        <p className="text-[15px] text-zinc">
          {mode === "paiement" ? `Vous réglez ${prix === 0 ? "0 €" : `${euros(prix)} TTC par mois`} sur la page de paiement sécurisée de Stripe, puis votre offre ${nomPlan} s'active aussitôt. Sans durée d'engagement : vous résiliez quand vous voulez, depuis cette page.`
            : mode === "changement" ? `Le nouveau prix s'applique à votre abonnement ; l'écart de la période en cours est ajusté au prorata sur votre prochaine facture.`
            : `La demande est enregistrée pour l'offre ${nomPlan}, à ${prix === 0 ? "0 €" : `${euros(prix)} par mois TTC`}. Le paiement en ligne ouvre prochainement : nous activons l'offre sur votre compte et vous prévenons avant toute facturation.`}
        </p>
      </Formulaire>
    </div>
  );
}
