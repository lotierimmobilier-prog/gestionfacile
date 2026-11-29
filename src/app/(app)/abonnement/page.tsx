import { SimulateurPrix } from "@/components/accueil/simulateur-prix";
import { Message } from "@/components/ui";
import { premierPrix, prixIllimite, type Palier } from "@/lib/tarifs";
import { euros } from "@/lib/argent";
import { joursEssaiRestants } from "@/lib/offres";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Plan } from "@/lib/types";

export const metadata = { title: "Abonnement" };

// Ce que toutes les offres comprennent, y compris la gratuite.
const SOCLE = ["Biens, baux, loyers et quittances", "Révision du loyer et régularisation des charges",
  "États des lieux et compte locatif", "Aide à la déclaration des revenus fonciers", "Rappels sur le tableau de bord"];

type PlanComplet = Plan & { plan_fonctionnalites: { fonctionnalite_code: string }[] };

const prix = (p: Plan, paliers: Palier[] = []) =>
  p.code === "plus" && paliers.length ? `De ${euros(premierPrix(paliers) ?? 0)} à ${euros(prixIllimite(paliers) ?? 0)} par mois` : p.prix_mensuel_cents === null ? "Tarif à venir" : p.prix_mensuel_cents === 0 ? "0 € à vie" : `${euros(p.prix_mensuel_cents)} par mois`;

export default async function Abonnement({ searchParams }: { searchParams: Promise<{ motif?: string }> }) {
  const [{ motif }, c, supabase] = await Promise.all([searchParams, contexte(), supabaseServeur()]);
  const [{ data: p }, { data: f }] = await Promise.all([
    supabase.from("plans").select("*, plan_fonctionnalites(fonctionnalite_code)").order("ordre"),
    supabase.from("fonctionnalites").select("code, libelle"),
  ]);
  const plans = (p ?? []) as unknown as PlanComplet[];
  const { data: pal } = await supabase.from("paliers_tarifs").select("lots_max, prix_mensuel_cents").eq("plan_code", "plus").order("ordre");
  const paliers = (pal ?? []) as Palier[];
  const gratuits = plans.find((x) => x.code === "gratuit")?.lots_max ?? 2;
  const ouvert = (plan: PlanComplet, code: string) => plan.plan_fonctionnalites.some((x) => x.fonctionnalite_code === code);
  // Les fonctions dans l'ordre des offres : d'abord celles de Plus, puis celles réservées au Pro.
  const fonctions = (f ?? []).slice().sort((a, b) =>
    plans.filter((pl) => ouvert(pl, b.code)).length - plans.filter((pl) => ouvert(pl, a.code)).length);
  const joursEssai = joursEssaiRestants(c.abonnement, new Date());
  const lignes = [...SOCLE.map((libelle) => ({ code: libelle, libelle, socle: true })), ...fonctions.map((x) => ({ ...x, socle: false }))];
  const cellule = "border-b border-filet px-3 py-2.5 text-center";

  return (
    <div className="space-y-8">
      <header>
        <h1 className="px-1 text-4xl sm:text-[44px]">Abonnement</h1>
        <p className="mt-2 px-1 text-lg text-zinc">
          Vous êtes sur l'offre {c.plan.nom}
          {joursEssai !== null && joursEssai >= 0 && `, à l'essai encore ${joursEssai} jour${joursEssai > 1 ? "s" : ""}`}.
        </p>
      </header>

      {motif === "limite" && (
        <Message ton="alerte">
          Votre offre {c.plan.nom} comprend {c.quota.maximum} logements et vous les utilisez tous. Pour en ajouter, passez à l'offre supérieure. Vos données actuelles restent intactes.
        </Message>
      )}

      {/* Téléphone : une carte par offre, lisible sans défiler de côté. */}
      <div className="space-y-4 md:hidden">
        {plans.map((pl) => {
          const votre = pl.code === c.plan.code;
          return (
            <section key={pl.code} aria-label={`Offre ${pl.nom}`}
              className={`rounded-(--radius-carte) bg-page p-5 ${votre ? "ring-2 ring-email" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-2xl">{pl.nom}</h2>
                  <p className="text-sm text-zinc">{pl.edition === "pro" ? "Agences" : "Particuliers et SCI"}</p>
                </div>
                {votre && <span className="shrink-0 rounded-full bg-email-pale px-3 py-1 text-sm font-semibold text-email">Votre offre</span>}
              </div>
              <p className="mt-3 text-lg font-semibold">{prix(pl, paliers)}</p>
              <p className="mt-1 text-[15px]">{pl.lots_max ? `Jusqu'à ${pl.lots_max} logements` : "Logements sans limite"}</p>
              <ul className="mt-3 divide-y divide-filet text-[15px]">
                {lignes.map((ligne) => {
                  const oui = ligne.socle || ouvert(pl, ligne.code);
                  return (
                    <li key={ligne.code} className={`flex items-start justify-between gap-3 py-2 ${oui ? "" : "text-zinc"}`}>
                      <span>{ligne.libelle}</span>
                      {oui ? <span className="shrink-0 font-semibold text-acquit">Oui</span> : <span className="shrink-0" aria-label="Non compris">—</span>}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <div className="relative hidden overflow-x-auto rounded-(--radius-carte) bg-page p-5 sm:p-7 md:block">
        <table className="w-full min-w-[40rem] border-collapse text-[15px]">
          <caption className="sr-only">Barème des offres</caption>
          <thead>
            <tr className="align-bottom">
              <th className="w-[40%] border-b border-filet" />
              {plans.map((pl) => (
                <th key={pl.code} scope="col"
                  className={`border-b border-filet px-3 pb-3 pt-4 text-center font-normal ${pl.code === c.plan.code ? "rounded-t-2xl bg-email-pale" : ""}`}>
                  <span className="block text-2xl font-bold">{pl.nom}</span>
                  <span className="block text-sm text-zinc">{pl.edition === "pro" ? "Agences" : "Particuliers et SCI"}</span>
                  <span className="mt-2 block font-semibold">{prix(pl, paliers)}</span>
                  {pl.code === c.plan.code && <span className="mt-1 block text-sm font-semibold text-email">Votre offre</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row" className="border-b border-filet py-2.5 pr-3 text-left font-semibold">Nombre de logements</th>
              {plans.map((pl) => (
                <td key={pl.code} className={`${cellule} font-semibold ${pl.code === c.plan.code ? "bg-email-pale" : ""}`}>
                  {pl.lots_max ? `Jusqu'à ${pl.lots_max}` : "Sans limite"}
                </td>
              ))}
            </tr>
            {lignes.map((ligne) => (
              <tr key={ligne.code}>
                <th scope="row" className="border-b border-filet py-2.5 pr-3 text-left font-normal">{ligne.libelle}</th>
                {plans.map((pl) => {
                  const oui = ligne.socle || ouvert(pl, ligne.code);
                  return (
                    <td key={pl.code} className={`${cellule} ${pl.code === c.plan.code ? "bg-email-pale" : ""}`}>
                      {oui ? <span className="font-semibold text-acquit">Oui</span> : <span className="text-zinc" aria-label="Non compris">—</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {paliers.length > 0 && <SimulateurPrix paliers={paliers} gratuits={gratuits} />}
      <p className="px-1 text-[15px] text-zinc">La souscription en ligne des offres Plus et Pro Agence ouvrira prochainement.</p>
    </div>
  );
}
