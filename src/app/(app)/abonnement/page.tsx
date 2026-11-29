import { ChoixFormule } from "@/components/choix-formule";
import { Formulaire } from "@/components/formulaires";
import { Carte, Message, Partie } from "@/components/ui";
import { annulerDemandeOffre, resilierAbonnement, testerFormule } from "@/lib/actions-abonnement";
import { estProprietaire } from "@/lib/droits";
import { lireSecret } from "@/lib/integrations";
import { NOM_PRODUIT } from "@/lib/produit";
import { premierPrix, prixIllimite, prixPourLogements, type Palier } from "@/lib/tarifs";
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

export default async function Abonnement({ searchParams }: { searchParams: Promise<{ motif?: string; paiement?: string }> }) {
  const [{ motif, paiement }, c, supabase] = await Promise.all([searchParams, contexte(), supabaseServeur()]);
  const [{ data: p }, { data: f }] = await Promise.all([
    supabase.from("plans").select("*, plan_fonctionnalites(fonctionnalite_code)").order("ordre"),
    supabase.from("fonctionnalites").select("code, libelle"),
  ]);
  const plans = (p ?? []) as unknown as PlanComplet[];
  const [{ data: pal }, { data: palPro }, { data: demande }] = await Promise.all([
    supabase.from("paliers_tarifs").select("lots_max, prix_mensuel_cents").eq("plan_code", "plus").order("ordre"),
    supabase.from("paliers_tarifs").select("lots_max, prix_mensuel_cents").eq("plan_code", "pro").order("ordre"),
    supabase.from("abonnements").select("offre_souhaitee, lots_souhaites, demande_le").eq("organisation_id", c.organisation.id).maybeSingle(),
  ]);
  const paliers = (pal ?? []) as Palier[];
  const paliersDe = (code: string) => (code === "pro" ? ((palPro ?? []) as Palier[]) : paliers);
  const souhait = demande as { offre_souhaitee: string | null; lots_souhaites: number | null; demande_le: string | null } | null;
  const gratuits = plans.find((x) => x.code === "gratuit")?.lots_max ?? 2;
  const ouvert = (plan: PlanComplet, code: string) => plan.plan_fonctionnalites.some((x) => x.fonctionnalite_code === code);
  // Les fonctions dans l'ordre des offres : d'abord celles de Plus, puis celles réservées au Pro.
  const fonctions = (f ?? []).slice().sort((a, b) =>
    plans.filter((pl) => ouvert(pl, b.code)).length - plans.filter((pl) => ouvert(pl, a.code)).length);
  const joursEssai = joursEssaiRestants(c.abonnement, new Date());
  const lignes = [...SOCLE.map((libelle) => ({ code: libelle, libelle, socle: true })), ...fonctions.map((x) => ({ ...x, socle: false }))];
  const cellule = "border-b border-filet px-3 py-2.5 text-center";
  // L'offre au-dessus : la suivante de la même famille (un particulier ne se voit pas proposer l'offre des agences).
  const suivante = plans.filter((x) => x.ordre > c.plan.ordre && x.edition === c.plan.edition).sort((a, b) => a.ordre - b.ordre)[0] ?? null;
  const libelleDe = new Map((f ?? []).map((x) => [x.code as string, x.libelle as string]));
  const apports = suivante ? suivante.plan_fonctionnalites.map((x) => x.fonctionnalite_code).filter((code) => !ouvert(plans.find((x) => x.code === c.plan.code)!, code)).map((code) => libelleDe.get(code) ?? code) : [];
  const actuelle = plans.find((x) => x.code === c.plan.code);
  const fonctionsActuelles = actuelle ? actuelle.plan_fonctionnalites.map((x) => libelleDe.get(x.fonctionnalite_code) ?? x.fonctionnalite_code) : [];
  const titulaire = estProprietaire(c.role);
  const { data: admin } = await supabase.rpc("est_admin_plateforme");
  // Paiement en ligne : ouvert dès que la clé Stripe est réglée ; un abonnement déjà payé se modifie au lieu de se repayer.
  const paiementEnLigne = Boolean(await lireSecret("STRIPE_CLE_SECRETE"));
  const abonnementPaye = titulaire ? (((await supabase.rpc("stripe_du_compte", { p_org: c.organisation.id })).data ?? []) as { abonnement: string | null }[])[0]?.abonnement ?? null : null;

  return (
    <div className="space-y-8">
      <header>
        <h1 className="px-1 text-4xl sm:text-[44px]">Abonnement</h1>
        <p className="mt-2 px-1 text-lg text-zinc">
          Vous êtes sur l'offre {c.plan.nom}
          {joursEssai !== null && joursEssai >= 0 && `, à l'essai encore ${joursEssai} jour${joursEssai > 1 ? "s" : ""}`}.
        </p>
      </header>

      {paiement === "ok" && <Message ton="ok">Paiement reçu, merci. L'activation de votre offre est en cours : rechargez la page dans quelques secondes si elle n'apparaît pas déjà.</Message>}
      {paiement === "annule" && <Message ton="alerte">Le paiement a été annulé : rien n'a été prélevé et votre offre n'a pas changé.</Message>}

      {motif === "limite" && (
        <Message ton="alerte">
          Votre offre {c.plan.nom} comprend {c.quota.maximum} logements et vous les utilisez tous. Pour en ajouter, passez à l'offre supérieure. Vos données actuelles restent intactes.
        </Message>
      )}

      {admin === true && (
        <Partie titre="Tester une formule (administration)">
          <Carte>
            <p className="text-[15px] text-zinc">Réservé à l'administration : mettez ce compte sur une autre formule, tout de suite, pour la tester. Vos données ne sont pas touchées ; les pages et les options changent selon la formule. Le nom, le type du compte et les mentions légales de l'agence restent enregistrés.</p>
            <div className="mt-3 flex flex-wrap gap-3">
              {plans.map((pl) => (
                <form key={pl.code} action={testerFormule}>
                  <input type="hidden" name="plan" value={pl.code} />
                  <button disabled={pl.code === c.plan.code} className={`min-h-11 rounded-full px-5 font-semibold ${pl.code === c.plan.code ? "bg-email-pale text-email" : "border border-filet hover:bg-zinc-pale"}`}>
                    {pl.nom}{pl.code === c.plan.code ? " (actuelle)" : ""}
                  </button>
                </form>
              ))}
            </div>
          </Carte>
        </Partie>
      )}

      <Partie titre="Votre offre">
        <Carte>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-2xl font-bold">{c.plan.nom}</p>
              <p className="text-[15px] text-zinc">{c.plan.edition === "pro" ? "Agences" : "Particuliers et SCI"}</p>
            </div>
            <p className="text-lg font-semibold">{prix(c.plan, paliers)}</p>
          </div>
          <p className="mt-3">
            {c.quota.maximum ? `${c.quota.utilises} logement${c.quota.utilises > 1 ? "s" : ""} utilisé${c.quota.utilises > 1 ? "s" : ""} sur ${c.quota.maximum}.` : `${c.quota.utilises} logement${c.quota.utilises > 1 ? "s" : ""}, sans limite.`}
            {joursEssai !== null && joursEssai >= 0 && ` Essai gratuit : encore ${joursEssai} jour${joursEssai > 1 ? "s" : ""}.`}
          </p>
          {souhait?.offre_souhaitee && (
            <div className="mt-4 rounded-2xl bg-email-pale p-4 text-[15px]">
              <p><strong>Demande en cours :</strong> offre {plans.find((x) => x.code === souhait.offre_souhaitee)?.nom ?? souhait.offre_souhaitee}, {souhait.lots_souhaites} logement{(souhait.lots_souhaites ?? 0) > 1 ? "s" : ""}
                {(() => { const px = prixPourLogements(paliersDe(souhait.offre_souhaitee), souhait.lots_souhaites ?? 0, souhait.offre_souhaitee === "pro" ? 0 : gratuits); return px ? `, ${euros(px)} par mois TTC` : ""; })()}. Nous l'activons sur votre compte.</p>
              {titulaire && <form action={annulerDemandeOffre} className="mt-2"><button className="min-h-11 rounded-full px-3 font-semibold text-tampon hover:bg-tampon-pale">Annuler ma demande</button></form>}
            </div>
          )}
          {fonctionsActuelles.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-[15px]">{fonctionsActuelles.map((x) => <li key={x}>{x}</li>)}</ul>}
        </Carte>
      </Partie>

      {!suivante && c.plan.code !== "gratuit" && titulaire && paliersDe(c.plan.code).length > 0 && (
        <Partie titre="Adapter mon nombre de logements">
          <Carte>
            <ChoixFormule plan={c.plan.code} nomPlan={c.plan.nom} paliers={paliersDe(c.plan.code)} gratuits={c.plan.code === "pro" ? 0 : gratuits} initial={souhait?.offre_souhaitee === c.plan.code && souhait.lots_souhaites ? souhait.lots_souhaites : Math.max(c.quota.utilises, 5)} libelleBouton={abonnementPaye ? "Changer mon nombre de logements" : "Demander ce changement"} mode={abonnementPaye ? "changement" : "demande"} />
          </Carte>
        </Partie>
      )}

      {suivante ? (
        <Partie titre={`Passer à l'offre ${suivante.nom}`}>
          <Carte className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="text-2xl font-bold">{suivante.nom}</p>
              <p className="text-lg font-semibold">{prix(suivante, paliers)}</p>
            </div>
            <p>{suivante.lots_max ? `Jusqu'à ${suivante.lots_max} logements.` : "Davantage de logements, selon la formule choisie."}</p>
            {apports.length > 0 && (
              <div><p className="font-semibold">Ce que vous gagnez</p><ul className="mt-1 list-disc space-y-1 pl-5 text-[15px]">{apports.map((x) => <li key={x}>{x}</li>)}</ul></div>
            )}
            {titulaire ? (
              <ChoixFormule plan={suivante.code} nomPlan={suivante.nom} paliers={paliersDe(suivante.code)} gratuits={suivante.code === "pro" ? 0 : gratuits} initial={souhait?.offre_souhaitee === suivante.code && souhait.lots_souhaites ? souhait.lots_souhaites : Math.max(c.quota.utilises, 5)} libelleBouton={paiementEnLigne ? `Payer et activer l'offre ${suivante.nom}` : `Demander l'offre ${suivante.nom}`} mode={paiementEnLigne ? "paiement" : "demande"} />
            ) : <p className="text-[15px] text-zinc">Seul le titulaire du compte peut choisir l'offre.</p>}
          </Carte>
        </Partie>
      ) : (
        <Message ton="ok">Vous avez l'offre la plus complète de votre famille : rien à ajouter.</Message>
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
      {!paiementEnLigne && <p className="px-1 text-[15px] text-zinc">La souscription en ligne des offres Plus et Pro Agence ouvrira prochainement.</p>}

      <Partie titre="Résilier mon abonnement">
        {c.plan.code === "gratuit" ? (
          <Carte><p className="text-zinc">Vous êtes sur l'offre gratuite, sans engagement : il n'y a rien à résilier. Votre compte reste ouvert aussi longtemps que vous le souhaitez.</p></Carte>
        ) : titulaire ? (
          <Carte>
            <p>{abonnementPaye ? `En résiliant, votre offre reste active jusqu'à la fin de la période déjà payée, sans nouveau prélèvement ; ensuite` : "En résiliant,"} votre compte repasse à l'offre gratuite ({gratuits} logement{gratuits > 1 ? "s" : ""}). <strong>Vos données sont conservées</strong> : rien n'est supprimé. Les options de l'offre {c.plan.nom} cessent ; au-delà de la limite de l'offre gratuite, vous ne pouvez plus ajouter de logement. Vous pourrez reprendre une offre à tout moment.</p>
            <Formulaire action={resilierAbonnement} envoyer="Résilier mon abonnement" className="mt-4">
              <label className="flex items-start gap-2 text-[15px]"><input type="checkbox" name="confirmer" className="mt-1 h-4 w-4 accent-email" />Je confirme vouloir résilier l'offre {c.plan.nom} de mon compte {NOM_PRODUIT}.</label>
            </Formulaire>
          </Carte>
        ) : (
          <Carte><p className="text-zinc">Seul le titulaire du compte peut résilier l'abonnement.</p></Carte>
        )}
      </Partie>
    </div>
  );
}
