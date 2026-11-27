import { Check } from "lucide-react";
import { Carte, Message, Pastille } from "@/components/ui";
import { euros } from "@/lib/argent";
import { joursEssaiRestants } from "@/lib/offres";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Plan } from "@/lib/types";

export const metadata = { title: "Abonnement" };

const GRATUIT = ["Biens, baux, loyers et quittances", "Révision du loyer et régularisation des charges",
  "États des lieux et compte locatif", "Aide à la déclaration des revenus fonciers", "Rappels sur le tableau de bord"];

type PlanComplet = Plan & { plan_fonctionnalites: { fonctionnalites: { libelle: string } }[] };

export default async function Abonnement({ searchParams }: { searchParams: Promise<{ motif?: string }> }) {
  const [{ motif }, c, supabase] = await Promise.all([searchParams, contexte(), supabaseServeur()]);
  const { data } = await supabase.from("plans").select("*, plan_fonctionnalites(fonctionnalites(libelle))").order("ordre");
  const plans = (data ?? []) as unknown as PlanComplet[];
  const joursEssai = joursEssaiRestants(c.abonnement, new Date());

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Abonnement</h1>
        <p className="mt-1 text-discret">
          Vous êtes sur l'offre {c.plan.nom}
          {joursEssai !== null && joursEssai >= 0 && `, à l'essai encore ${joursEssai} jour${joursEssai > 1 ? "s" : ""}`}.
        </p>
      </header>

      {motif === "limite" && (
        <Message ton="alerte">
          Votre offre {c.plan.nom} comprend {c.quota.maximum} logements et vous les utilisez tous. Pour en ajouter, passez à l'offre supérieure. Vos données actuelles restent intactes.
        </Message>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((p) => {
          const actuel = p.code === c.plan.code;
          const inclus = p.code === "gratuit" ? GRATUIT : p.plan_fonctionnalites.map((f) => f.fonctionnalites.libelle);
          return (
            <Carte key={p.code} className={actuel ? "border-marque ring-1 ring-marque" : ""}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-bold">{p.nom}</h2>
                {actuel && <Pastille ton="marque">Votre offre</Pastille>}
              </div>
              <p className="mt-1 text-sm text-discret">
                {p.edition === "pro" ? "Pour les agences" : "Pour les particuliers et les SCI"} ·{" "}
                {p.lots_max ? `jusqu'à ${p.lots_max} logements` : "logements sans limite"}
              </p>
              <p className="mt-4 font-[family-name:var(--font-titre)] text-2xl font-bold">
                {p.prix_mensuel_cents === null ? "Tarif à venir" : p.prix_mensuel_cents === 0 ? "0 € à vie" : `${euros(p.prix_mensuel_cents)} par mois`}
              </p>
              <p className="mt-4 text-sm font-medium">{p.code === "gratuit" ? "Compris" : p.code === "plus" ? "Tout le Gratuit, et en plus" : "Toutes les fonctions, dont"}</p>
              <ul className="mt-2 space-y-1.5 text-sm">
                {inclus.slice(0, 9).map((ligne) => (
                  <li key={ligne} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden="true" />{ligne}</li>
                ))}
              </ul>
              {!actuel && p.code !== "gratuit" && (
                <p className="mt-5 rounded-xl bg-creux px-3 py-2 text-sm text-discret">La souscription en ligne ouvrira prochainement.</p>
              )}
            </Carte>
          );
        })}
      </div>
    </div>
  );
}
