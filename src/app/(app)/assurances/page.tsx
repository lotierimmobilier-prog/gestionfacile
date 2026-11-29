import { notFound } from "next/navigation";
import { Formulaire } from "@/components/formulaires";
import { Bouton, Carte, Champ, Etat, Message, Partie, classeSaisie } from "@/components/ui";
import { adhererGli, annulerCotisationGli, creerContratGli, payerCotisationGli, reglerMargeGli, resilierGli, validerCotisationGli } from "@/lib/actions-pro";
import { euros } from "@/lib/argent";
import { taux } from "@/lib/crg";
import { aujourdhuiParis, dateLongue, moisAnnee } from "@/lib/dates";
import { peutComptabiliser, peutGerer } from "@/lib/droits";
import { lireLocations, nomLocataires } from "@/lib/locations";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Garantie des loyers impayés" };

type Contrat = { id: string; assureur: string; numero: string; taux: number; date_debut: string; marge_taux: number };
type Adhesion = { bail_id: string; contrat_id: string; date_adhesion: string; date_fin: string | null };
type Cotisation = { id: string; contrat_id: string; mois: string; nb: number; assiette_cents: number; total_cents: number; facture_cents: number; marge_cents: number; statut: "calculee" | "payee" | "annulee"; payee_le: string | null };
type Simulation = { nb: number; assiette_cents: number; total_cents: number; facture_cents: number; marge_cents: number; taux: number; marge_taux: number; lignes: { bail_id: string; lot: string; locataire: string | null; assiette_cents: number; cotisation_cents: number; facture_cents: number }[] };
const ETATS = { calculee: { libelle: "À payer", ton: "alerte" }, payee: { libelle: "Payée", ton: "ok" }, annulee: { libelle: "Annulée", ton: "neutre" } } as const;

export default async function Assurances({ searchParams }: { searchParams: Promise<{ contrat?: string; mois?: string }> }) {
  const c = await contexte();
  if (c.plan.edition !== "pro") notFound();
  const q = await searchParams;
  const supabase = await supabaseServeur();
  const [{ data: k }, { data: a }, { data: h }, locations] = await Promise.all([
    supabase.from("contrats_gli").select("*").eq("organisation_id", c.organisation.id).order("created_at"),
    supabase.from("adhesions_gli").select("*").eq("organisation_id", c.organisation.id),
    supabase.from("cotisations_gli").select("*").eq("organisation_id", c.organisation.id).order("mois", { ascending: false }),
    lireLocations(c.organisation.id),
  ]);
  const contrats = ((k ?? []) as Contrat[]).map((x) => ({ ...x, marge_taux: Number(x.marge_taux ?? 0) })), adhesions = (a ?? []) as Adhesion[], cotisations = ((h ?? []) as Cotisation[]).map((x) => ({ ...x, marge_cents: x.marge_cents ?? 0, facture_cents: x.facture_cents ?? x.total_cents }));
  const actives = locations.filter((l) => l.statut === "actif" && !l.est_demo);
  const couverte = (bail: string) => adhesions.find((x) => x.bail_id === bail && !x.date_fin);
  const gerer = peutGerer(c.role), comptable = peutComptabiliser(c.role);
  const moisCourant = aujourdhuiParis().slice(0, 7);
  const contrat = contrats.find((x) => x.id === q.contrat);
  const mois = /^\d{4}-\d{2}$/.test(q.mois ?? "") ? q.mois! : undefined;
  let s: Simulation | null = null, refus: string | null = null;
  if (contrat && mois) {
    const { data, error } = await supabase.rpc("simuler_cotisation_gli", { p_contrat: contrat.id, p_mois: `${mois}-01` });
    if (error) refus = error.code?.startsWith("GF") ? error.message : "Le calcul n'a pas pu aboutir."; else s = data;
  }
  const dejaEtablie = contrat && mois && cotisations.some((x) => x.contrat_id === contrat.id && x.mois === `${mois}-01` && x.statut !== "annulee");

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Garantie des loyers impayés</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Le contrat souscrit pour vos propriétaires, les locations couvertes, et la cotisation à régler chaque mois à l'assureur.</p>
      </header>

      {contrats.map((x) => {
        const couvertes = actives.filter((l) => couverte(l.id)?.contrat_id === x.id);
        const libres = actives.filter((l) => !couverte(l.id));
        return (
          <Partie key={x.id} titre={`${x.assureur}, contrat ${x.numero}`}>
            <p className="text-[15px] text-zinc">Cotisation à l'assureur : {taux(x.taux)} % du loyer charges comprises. En vigueur depuis le {dateLongue(x.date_debut)}.</p>
            <p className="mt-1 text-[15px] text-zinc">
              {x.marge_taux > 0 ? <>Marge de votre agence : <strong className="text-encre">{taux(x.marge_taux)} point{x.marge_taux > 1 ? "s" : ""}</strong>. Vos propriétaires sont facturés {taux(x.taux + x.marge_taux)} % ; l'assureur est payé {taux(x.taux)} %, sur un bordereau qui n'affiche pas la marge.</> : "Pas de marge : vos propriétaires sont facturés au taux de l'assureur."}
            </p>
            {gerer && (
              <Formulaire action={reglerMargeGli} envoyer="Enregistrer la marge" className="mt-3 flex flex-wrap items-end gap-3 space-y-0!">
                <input type="hidden" name="contrat" value={x.id} />
                <Champ libelle="Marge (points de %)" aide="Pour les prochaines cotisations seulement."><input name="marge" inputMode="decimal" defaultValue={String(x.marge_taux).replace(".", ",")} className={`${classeSaisie} max-w-32`} /></Champ>
              </Formulaire>
            )}
            {couvertes.length > 0 && (
              <ul className="mt-4 divide-y divide-filet border-t border-filet">
                {couvertes.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                    <p className="min-w-0 flex-1 basis-56"><span className="font-semibold">{nomLocataires(l)}</span><span className="text-zinc">, {l.lot.designation}</span></p>
                    <span className="chiffres text-[15px] text-zinc">{euros(Math.round((l.loyer_cents + l.charges_cents) * x.taux / 100))} par mois</span>
                    {gerer && (
                      <form action={resilierGli}>
                        <input type="hidden" name="bail" value={l.id} />
                        <button aria-label={`Retirer ${nomLocataires(l)} de la garantie`} className="rounded-full px-3 py-2 text-sm font-semibold text-tampon hover:bg-tampon-pale">Retirer</button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {gerer && libres.length > 0 && (
              <Formulaire action={adhererGli} envoyer="Couvrir cette location" className="mt-5 flex flex-wrap items-end gap-3 space-y-0!">
                <input type="hidden" name="contrat" value={x.id} />
                <Champ libelle={`Location à couvrir, contrat ${x.numero}`}>
                  <select name="bail" className={classeSaisie} defaultValue="">
                    <option value="" disabled>Choisir…</option>
                    {libres.map((l) => <option key={l.id} value={l.id}>{nomLocataires(l)}, {l.lot.designation}</option>)}
                  </select>
                </Champ>
                <Champ libelle="Couverte depuis le"><input name="date" type="date" required defaultValue={aujourdhuiParis()} className={classeSaisie} /></Champ>
              </Formulaire>
            )}
          </Partie>
        );
      })}

      {contrats.length > 0 && (
        <Partie titre="Cotisation du mois">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <Champ libelle="Contrat">
              <select name="contrat" className={classeSaisie} defaultValue={contrat?.id ?? contrats[0].id}>
                {contrats.map((x) => <option key={x.id} value={x.id}>{x.assureur}, {x.numero}</option>)}
              </select>
            </Champ>
            <Champ libelle="Mois"><input name="mois" type="month" required defaultValue={mois ?? moisCourant} className={classeSaisie} /></Champ>
            <Bouton ton="contour">Calculer la cotisation</Bouton>
          </form>
          {refus && <div className="mt-5"><Message ton="bloquant">{refus}</Message></div>}
          {s && contrat && mois && (
            <div className="mt-6 max-w-2xl space-y-4 border-t border-filet pt-6">
              <h3 className="text-xl font-semibold first-letter:uppercase">{moisAnnee(`${mois}-01`)}, {contrat.assureur}</h3>
              {s.nb === 0 ? <p className="text-zinc">Aucune location couverte n'a de loyer appelé ce mois-là.</p> : (
                <>
                  <ul className="chiffres divide-y divide-filet text-[15px]">
                    {s.lignes.map((l) => (
                      <li key={l.bail_id} className="flex justify-between gap-4 py-2">
                        <span>{l.locataire}, {l.lot} <span className="text-zinc">({euros(l.assiette_cents)})</span></span><span>{euros(l.cotisation_cents)}{l.facture_cents !== l.cotisation_cents && <span className="text-zinc"> · facturé {euros(l.facture_cents)}</span>}</span>
                      </li>
                    ))}
                    <li className="flex justify-between gap-4 pt-3 font-semibold"><span>Cotisation à régler à l'assureur</span><span>{euros(s.total_cents)}</span></li>
                    {s.marge_cents > 0 && <>
                      <li className="flex justify-between gap-4 pt-1"><span>Facturé aux propriétaires</span><span>{euros(s.facture_cents)}</span></li>
                      <li className="flex justify-between gap-4 pt-1 text-zinc"><span>Dont votre marge</span><span>{euros(s.marge_cents)}</span></li>
                    </>}
                  </ul>
                  {dejaEtablie ? <p className="text-[15px] text-zinc">La cotisation de ce mois est déjà établie.</p> : comptable && (
                    <Formulaire action={validerCotisationGli} envoyer="Établir la cotisation">
                      <input type="hidden" name="contrat" value={contrat.id} /><input type="hidden" name="mois" value={`${mois}-01`} />
                    </Formulaire>
                  )}
                </>
              )}
            </div>
          )}
        </Partie>
      )}

      {cotisations.length > 0 && (
        <Partie titre="Cotisations établies">
          <ul className="divide-y divide-filet">
            {cotisations.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4 first:pt-0 last:pb-0">
                <div className={`min-w-0 flex-1 basis-56 ${x.statut === "annulee" ? "text-zinc line-through" : ""}`}>
                  <h3 className="font-semibold first-letter:uppercase">{moisAnnee(x.mois)}, {contrats.find((y) => y.id === x.contrat_id)?.assureur}</h3>
                  <p className="chiffres text-sm text-zinc">{x.nb} location{x.nb > 1 ? "s" : ""}, {euros(x.total_cents)} à l'assureur{x.marge_cents > 0 ? `, marge ${euros(x.marge_cents)}` : ""}{x.payee_le ? `, payée le ${dateLongue(x.payee_le)}` : ""}</p>
                </div>
                <Etat ton={ETATS[x.statut].ton}>{ETATS[x.statut].libelle}</Etat>
                {x.statut !== "annulee" && <a href={`/assurances/bordereau/${x.id}`} target="_blank" rel="noopener" className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">Bordereau pour l'assureur<span className="sr-only"> de {moisAnnee(x.mois)} (PDF)</span></a>}
                {comptable && x.statut === "calculee" && (
                  <>
                    <Formulaire action={payerCotisationGli} envoyer="Marquer payée" className="space-y-2!">
                      <input type="hidden" name="cotisation" value={x.id} />
                    </Formulaire>
                    <form action={annulerCotisationGli}>
                      <input type="hidden" name="cotisation" value={x.id} />
                      <button aria-label={`Annuler la cotisation de ${moisAnnee(x.mois)}`} className="rounded-full px-3 py-2 text-sm font-semibold text-tampon hover:bg-tampon-pale">Annuler</button>
                    </form>
                  </>
                )}
              </li>
            ))}
          </ul>
        </Partie>
      )}

      {gerer && (
        <Partie titre={contrats.length ? "Ajouter un contrat" : "Enregistrer votre contrat"} id="ajouter">
          <Formulaire action={creerContratGli} envoyer="Enregistrer le contrat" className="max-w-2xl">
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Assureur"><input name="assureur" required className={classeSaisie} /></Champ>
              <Champ libelle="Numéro du contrat"><input name="numero" required className={classeSaisie} /></Champ>
              <Champ libelle="Taux de cotisation (%)" aide="Pourcentage du loyer charges comprises, tel qu'il figure à votre contrat. Exemple : 2,5."><input name="taux" inputMode="decimal" required placeholder="2,5" className={classeSaisie} /></Champ>
              <Champ libelle="Votre marge (points de %, facultatif)" aide="Ajoutée au taux de l'assureur sur la facture du propriétaire ; l'assureur est payé sans elle. Laissez vide si vous n'en prenez pas."><input name="marge" inputMode="decimal" placeholder="0,5" className={classeSaisie} /></Champ>
              <Champ libelle="Date d'effet"><input name="date_debut" type="date" required defaultValue={aujourdhuiParis()} className={classeSaisie} /></Champ>
            </div>
          </Formulaire>
        </Partie>
      )}
      {contrats.length === 0 && !gerer && <Carte><p className="text-zinc">Aucun contrat enregistré.</p></Carte>}
    </div>
  );
}
