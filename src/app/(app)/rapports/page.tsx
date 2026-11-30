import Link from "next/link";
import { Carte, Etat, Message, Partie } from "@/components/ui";
import { euros } from "@/lib/argent";
import { lireBilan } from "@/lib/bilan";
import { creditsDeLAnnee } from "@/lib/credits-annee";
import { aujourdhuiParis } from "@/lib/dates";
import { calculerFoncier, calculerMeuble, libelleCategorie, totauxDepenses, type ParametreFiscal } from "@/lib/fiscal";
import { calculerRentabilite, pourcentLisible, type BailRentabilite } from "@/lib/rentabilite";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Rapports" };

export default async function Rapports({ searchParams }: { searchParams: Promise<{ annee?: string }> }) {
  const c = await contexte();
  const courante = Number(aujourdhuiParis().slice(0, 4));
  const demandee = Number((await searchParams).annee);
  const annee = Number.isInteger(demandee) && demandee >= courante - 5 && demandee <= courante ? demandee : courante;
  const supabase = await supabaseServeur();
  const [{ bilan: lu }, { data: p }, { data: exportOuvert }, { data: prixLus }, credits, { data: bauxLus }] = await Promise.all([
    lireBilan(supabase, c.organisation.id, annee),
    supabase.from("parametres_fiscaux").select("*"),
    supabase.rpc("a_fonctionnalite", { p_org: c.organisation.id, p_code: "export_comptable" }),
    supabase.from("lots").select("id, prix_achat_cents").eq("organisation_id", c.organisation.id).not("prix_achat_cents", "is", null),
    creditsDeLAnnee(supabase, c.organisation.id, annee),
    supabase.from("baux").select("lot_id, date_debut, date_fin, loyer_cents").eq("organisation_id", c.organisation.id).eq("est_demo", false).lte("date_debut", `${annee}-12-31`).or(`date_fin.is.null,date_fin.gte.${annee}-01-01`),
  ]);
  const prixAchat = new Map(((prixLus ?? []) as { id: string; prix_achat_cents: number }[]).map((x) => [x.id, x.prix_achat_cents]));
  const bilan = lu ?? { annee, lots: [], depenses_sans_logement: {} };
  const bauxDuLot = (lotId: string): BailRentabilite[] => ((bauxLus ?? []) as (BailRentabilite & { lot_id: string })[]).filter((b) => b.lot_id === lotId);
  const parametres = (p ?? []) as ParametreFiscal[];
  const foncier = calculerFoncier(bilan, parametres, credits), meuble = calculerMeuble(bilan, parametres, credits);
  const sansLogement = Object.entries(bilan.depenses_sans_logement);
  const totalLoyers = bilan.lots.reduce((s, l) => s + l.loyers_cents, 0), totalCharges = bilan.lots.reduce((s, l) => s + l.charges_cents, 0);
  const totalDepenses = bilan.lots.reduce((s, l) => s + totauxDepenses(l.depenses).total, 0) + sansLogement.reduce((s, [, v]) => s + v, 0);
  const vide = bilan.lots.length === 0 && sansLogement.length === 0;
  const rentabilites = bilan.lots.map((l) => ({ l, r: calculerRentabilite({ prixAchatCents: prixAchat.get(l.lot_id) ?? null, loyersCents: l.loyers_cents, depensesProprietaireCents: totauxDepenses(l.depenses).proprietaire, baux: bauxDuLot(l.lot_id), annee, aujourdhui: aujourdhuiParis() }) }));
  const reparties = bilan.lots.reduce((s, l) => s + (l.reparties_cents ?? 0), 0);
  const avecPrix = rentabilites.filter((x) => x.r);

  return (
    <div className="space-y-8">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Rapports</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Ce que vos logements ont rapporté et coûté dans l'année, et de quoi préparer votre déclaration de revenus.</p>
        <nav aria-label="Année" className="mt-5 flex flex-wrap gap-2">
          {[courante, courante - 1, courante - 2].map((a) => (
            <Link key={a} href={`/rapports?annee=${a}`} aria-current={a === annee ? "page" : undefined}
              className={`chiffres rounded-full px-4 py-2 text-[15px] font-semibold ${a === annee ? "bg-email text-white" : "bg-page text-zinc hover:text-encre"}`}>{a}</Link>
          ))}
        </nav>
      </header>

      {vide ? (
        <Carte><p className="text-zinc">Aucun loyer encaissé ni dépense enregistrée en {annee}.</p></Carte>
      ) : (
        <>
          <dl className="grid gap-4 sm:grid-cols-3">
            {[["Loyers encaissés", totalLoyers], ["Charges reçues des locataires", totalCharges], ["Dépenses payées", totalDepenses]].map(([libelle, cents]) => (
              <Carte key={libelle as string} className="p-5!">
                <dt className="text-[15px] text-zinc">{libelle}</dt>
                <dd className="chiffres mt-1 text-[28px] font-semibold">{euros(cents as number)}</dd>
              </Carte>
            ))}
          </dl>

          <Partie titre={`Par logement, en ${annee}`}>
            <p className="mb-4 max-w-2xl text-[15px] text-zinc">Sont comptés les paiements reçus dans l'année, quelle que soit la période de loyer qu'ils règlent.</p>
            <div className="relative overflow-x-auto">
              <table className="chiffres w-full min-w-[36rem] text-[15px]">
                <thead><tr className="border-b border-filet text-left text-sm text-zinc">
                  <th scope="col" className="py-2 pr-4 font-medium">Logement</th><th scope="col" className="py-2 pr-4 text-right font-medium">Loyers</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Charges reçues</th><th scope="col" className="py-2 pr-4 text-right font-medium">Dépenses récupérables</th>
                  <th scope="col" className="py-2 text-right font-medium">Dépenses à votre charge</th>
                </tr></thead>
                <tbody className="divide-y divide-filet">
                  {bilan.lots.map((l) => {
                    const d = totauxDepenses(l.depenses);
                    return (
                      <tr key={l.lot_id}>
                        <th scope="row" className="py-3 pr-4 text-left font-semibold">{l.designation} {l.meuble && <Etat ton="neutre">Meublé</Etat>}</th>
                        <td className="py-3 pr-4 text-right">{euros(l.loyers_cents)}</td><td className="py-3 pr-4 text-right">{euros(l.charges_cents)}</td>
                        <td className="py-3 pr-4 text-right">{euros(d.recuperable)}</td><td className="py-3 text-right">{euros(d.proprietaire)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {sansLogement.length > 0 && (
              <p className="mt-4 text-[15px] text-zinc">Dépenses sans logement précisé : {sansLogement.map(([code, cents]) => `${libelleCategorie(code).toLowerCase()} ${euros(cents)}`).join(", ")}. Aucun logement en gestion ne peut les recevoir : elles n'entrent pas dans les calculs ci-dessous.</p>
            )}
            {reparties > 0 && (
              <p className="mt-4 max-w-2xl text-[15px] text-zinc">Les dépenses saisies pour « Tous » ({euros(reparties)} en {annee}) sont réparties entre vos logements en gestion : à parts égales, ou au prorata du prix d'achat ou de la surface quand ils sont tous renseignés. Elles sont comprises dans les colonnes de dépenses ci-dessus.</p>
            )}
          </Partie>

          <Partie titre="Rentabilité de vos biens" id="rentabilite">
            {avecPrix.length === 0 ? (
              <p className="max-w-2xl text-[15px] text-zinc">Indiquez le prix d'achat d'un logement sur sa fiche (Biens) pour voir sa rentabilité : les loyers de l'année rapportés à ce que le bien a coûté.</p>
            ) : (
              <>
                <p className="mb-4 max-w-2xl text-[15px] text-zinc">Brute : loyers encaissés en {annee} (hors charges) ÷ prix d'achat. Nette : on retire en plus les dépenses à votre charge. Quand un logement n'a pas été loué toute l'année, la durée de location est précisée, avec la rentabilité brute annualisée (douze loyers du bail ÷ prix d'achat). Un indicateur, pas un conseil financier.</p>
                <div className="relative overflow-x-auto">
                  <table className="chiffres w-full min-w-[26rem] text-[15px]">
                    <thead><tr className="border-b border-filet text-left text-sm text-zinc">
                      <th scope="col" className="py-2 pr-4 font-medium">Logement</th><th scope="col" className="py-2 pr-4 text-right font-medium">Prix d'achat</th>
                      <th scope="col" className="py-2 pr-4 text-right font-medium">Rentabilité brute</th><th scope="col" className="py-2 text-right font-medium">Rentabilité nette</th>
                    </tr></thead>
                    <tbody className="divide-y divide-filet">
                      {avecPrix.map(({ l, r }) => (
                        <tr key={l.lot_id}>
                          <th scope="row" className="py-3 pr-4 text-left font-semibold">{l.designation}</th>
                          <td className="py-3 pr-4 text-right">{euros(prixAchat.get(l.lot_id)!)}</td>
                          <td className="py-3 pr-4 text-right font-semibold">{pourcentLisible(r!.bruteDixiemes)}
                            {r!.precision && <span className="block text-xs font-normal text-zinc">{r!.precision}{r!.bruteAnnualiseeDixiemes !== undefined ? `, soit ${pourcentLisible(r!.bruteAnnualiseeDixiemes)} par an au loyer du bail` : ""}</span>}</td>
                          <td className="py-3 text-right font-semibold">{pourcentLisible(r!.netteDixiemes)}{r!.precision && <span className="block text-xs font-normal text-zinc">{r!.precision}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Partie>

          {foncier && (
            <Partie titre="Location nue : revenus fonciers" id="foncier">
              <p className="mb-5 max-w-2xl text-[15px] text-zinc">Loyers hors charges encaissés en {annee} : <strong className="text-encre">{euros(foncier.recettesCents)}</strong>, pour {foncier.nbLocaux} logement{foncier.nbLocaux > 1 ? "s" : ""}.</p>
              <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
                <section aria-labelledby="micro-foncier">
                  <h3 id="micro-foncier" className="flex flex-wrap items-center gap-2 text-lg font-semibold">Micro-foncier {foncier.plusFavorable === "micro" && <Etat ton="ok">Revenu imposable le plus bas</Etat>}</h3>
                  {foncier.micro.possible ? (
                    <>
                      <p className="mt-2 text-[15px] text-zinc">Abattement forfaitaire de {foncier.micro.abattementPct} %, sans justificatif. Vous reportez les loyers sur la déclaration 2042, case 4BE.</p>
                      <p className="chiffres mt-3">Revenu imposable : <strong>{euros(foncier.micro.imposableCents)}</strong></p>
                    </>
                  ) : <p className="mt-2 text-[15px] text-zinc">Non ouvert : vos loyers dépassent {euros(foncier.micro.plafondCents)} sur l'année. Le régime réel s'applique.</p>}
                </section>
                <section aria-labelledby="reel-foncier">
                  <h3 id="reel-foncier" className="flex flex-wrap items-center gap-2 text-lg font-semibold">Régime réel {foncier.plusFavorable === "reel" && foncier.micro.possible && <Etat ton="ok">Revenu imposable le plus bas</Etat>}</h3>
                  <p className="mt-2 text-[15px] text-zinc">Charges réelles déduites, sur la déclaration 2044.</p>
                  <dl className="chiffres mt-3 grid grid-cols-[auto_1fr_auto] gap-x-4 gap-y-1.5 text-[15px]">
                    <div className="col-span-3 grid grid-cols-subgrid"><dt className="text-zinc">211</dt><dd>Loyers bruts encaissés</dd><dd className="text-right">{euros(foncier.recettesCents)}</dd></div>
                    {foncier.reel.lignes.map((l, i) => (
                      <div key={`${l.ligne}-${i}`} className="col-span-3 grid grid-cols-subgrid"><dt className="text-zinc">{l.ligne}</dt><dd>{l.libelle}</dd><dd className="text-right">{euros(-l.cents)}</dd></div>
                    ))}
                    <div className="col-span-3 grid grid-cols-subgrid border-t border-filet pt-2 font-semibold"><dt /><dd>{foncier.reel.resultatCents < 0 ? "Déficit foncier" : "Revenu imposable"}</dd><dd className="text-right">{euros(foncier.reel.resultatCents)}</dd></div>
                  </dl>
                </section>
              </div>
            </Partie>
          )}

          {meuble && (
            <Partie titre="Location meublée" id="meuble">
              <p className="max-w-2xl text-[15px] text-zinc">Recettes encaissées en {annee}, charges comprises : <strong className="text-encre">{euros(meuble.recettesCents)}</strong>.</p>
              {meuble.micro.possible
                ? <p className="chiffres mt-3">Micro-BIC, abattement de {meuble.micro.abattementPct} % : revenu imposable de <strong>{euros(meuble.micro.imposableCents)}</strong>.</p>
                : <p className="mt-3 text-[15px] text-zinc">Le micro-BIC n'est pas ouvert : vos recettes dépassent {euros(meuble.micro.plafondCents)}.</p>}
              <p className="mt-3 max-w-2xl text-[15px] text-zinc">Au régime réel, vos {euros(meuble.chargesCents)} de dépenses se déduisent, ainsi que l'amortissement du logement et des meubles : ce calcul demande une comptabilité, à confier à un expert-comptable.</p>
            </Partie>
          )}

          <Message ton="alerte">Ces chiffres préparent votre déclaration ; ils ne remplacent pas un conseil fiscal. Vérifiez les seuils et les numéros de ligne sur les formulaires de l'année, et le choix du régime avec votre conseiller.</Message>
        </>
      )}

      {!vide && (
        <Partie titre="Récapitulatif annuel">
          <p className="max-w-2xl text-[15px] text-zinc">Un PDF de {annee} : loyers, charges et dépenses par logement, et les chiffres pour votre déclaration de revenus. À garder, ou à remettre à votre comptable.</p>
          <a href={`/rapports/recapitulatif?annee=${annee}`} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-email-pale px-5 text-[15px] font-semibold text-email hover:bg-email hover:text-white">Télécharger le récapitulatif {annee}<span className="sr-only"> (PDF)</span></a>
        </Partie>
      )}

      <Partie titre="Export comptable">
        {exportOuvert ? (
          <>
            <p className="max-w-2xl text-[15px] text-zinc">Toutes les écritures validées de {annee}, dans un fichier lisible par un tableur ou par votre comptable.</p>
            <a href={`/rapports/export?annee=${annee}`} className="mt-4 inline-flex rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">Télécharger les écritures de {annee}<span className="sr-only"> (CSV)</span></a>
          </>
        ) : (
          <p className="max-w-2xl text-[15px] text-zinc">L'export des écritures fait partie des offres Plus et Pro Agence. <Link href="/abonnement" className="font-semibold text-email underline-offset-4 hover:underline">Voir les offres</Link></p>
        )}
      </Partie>
    </div>
  );
}
