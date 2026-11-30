import Link from "next/link";
import { Bouton, Carte, Champ, Etat, Message, Partie, classeSaisie } from "@/components/ui";
import { euros } from "@/lib/argent";
import { lireBilan, lireRapportAgence } from "@/lib/bilan";
import { creditsDeLAnnee } from "@/lib/credits-annee";
import { aujourdhuiParis } from "@/lib/dates";
import { calculerFoncier, calculerMeuble, libelleCategorie, totauxDepenses, type ParametreFiscal } from "@/lib/fiscal";
import { bilanCloisonne, resumerMandant, totauxAgence, type RapportAgence } from "@/lib/rapports-agence";
import { calculerRentabilite, pourcentLisible, type BailRentabilite } from "@/lib/rentabilite";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Rapports" };

export default async function Rapports({ searchParams }: { searchParams: Promise<{ annee?: string; mandat?: string }> }) {
  const c = await contexte();
  const courante = Number(aujourdhuiParis().slice(0, 4));
  const parametresUrl = await searchParams;
  const demandee = Number(parametresUrl.annee);
  const annee = Number.isInteger(demandee) && demandee >= courante - 5 && demandee <= courante ? demandee : courante;
  const supabase = await supabaseServeur();
  // Compte agence : on ne mélange jamais les propriétaires. Un sélecteur choisit le mandat (le rapport ne contient alors que ses logements, ses loyers et ses dépenses) ;
  // sans choix, la vue globale de l'agence (loyers encaissés pour compte de tiers, honoraires, TVA) remplace les calculs fiscaux, qui n'ont de sens que par propriétaire.
  const agence = c.organisation.type === "agence";
  const mandats = agence
    ? (((await supabase.from("mandats").select("id, numero, proprietaires(prenom, nom)").eq("organisation_id", c.organisation.id).order("numero")).data ?? []) as unknown as { id: string; numero: number; proprietaires: { prenom: string; nom: string } }[])
        .map((m) => ({ id: m.id, numero: m.numero, proprietaire: [m.proprietaires?.prenom, m.proprietaires?.nom].filter(Boolean).join(" ") }))
    : [];
  const mandat = agence ? mandats.find((m) => m.id === parametresUrl.mandat) ?? null : null;
  const vueGlobale = agence && !mandat;
  const rapportAgence = vueGlobale ? await lireRapportAgence(supabase, c.organisation.id, annee) : null;
  const requete = (a: number) => `annee=${a}${mandat ? `&mandat=${mandat.id}` : ""}`;
  const [{ bilan: lu, erreur: erreurBilan }, { data: p }, { data: exportOuvert }, { data: prixLus }, credits, { data: bauxLus }] = await Promise.all([
    lireBilan(supabase, c.organisation.id, annee, mandat?.id ?? null),
    supabase.from("parametres_fiscaux").select("*"),
    supabase.rpc("a_fonctionnalite", { p_org: c.organisation.id, p_code: "export_comptable" }),
    supabase.from("lots").select("id, prix_achat_cents").eq("organisation_id", c.organisation.id).not("prix_achat_cents", "is", null),
    creditsDeLAnnee(supabase, c.organisation.id, annee),
    supabase.from("baux").select("lot_id, date_debut, date_fin, loyer_cents").eq("organisation_id", c.organisation.id).eq("est_demo", false).lte("date_debut", `${annee}-12-31`).or(`date_fin.is.null,date_fin.gte.${annee}-01-01`),
  ]);
  const prixAchat = new Map(((prixLus ?? []) as { id: string; prix_achat_cents: number }[]).map((x) => [x.id, x.prix_achat_cents]));
  const bilan = lu ?? { annee, lots: [], depenses_sans_logement: {} };
  // Un rapport par propriétaire ne doit jamais contenir un logement d'un autre : en cas d'anomalie, on n'affiche rien plutôt qu'un mélange.
  if (mandat && !bilanCloisonne(bilan)) bilan.lots = [];
  const resume = resumerMandant(bilan);
  const aReaffecter = bilan.a_reaffecter?.nombre ? bilan.a_reaffecter : null;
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
            <Link key={a} href={`/rapports?${requete(a)}`} aria-current={a === annee ? "page" : undefined}
              className={`chiffres rounded-full px-4 py-2 text-[15px] font-semibold ${a === annee ? "bg-email text-white" : "bg-page text-zinc hover:text-encre"}`}>{a}</Link>
          ))}
        </nav>
        {agence && (
          <form method="get" action="/rapports" className="mt-5 flex max-w-2xl flex-wrap items-end gap-3">
            <input type="hidden" name="annee" value={annee} />
            <div className="min-w-64 flex-1">
              <Champ libelle="Rapport de" aide="Chaque propriétaire a son rapport : ses logements, ses loyers, ses dépenses. La vue globale de l'agence rassemble les honoraires et la TVA, sans mélanger les propriétaires.">
                <select name="mandat" defaultValue={mandat?.id ?? ""} className={classeSaisie}>
                  <option value="">Vue globale de l'agence</option>
                  {mandats.map((m) => <option key={m.id} value={m.id}>{m.proprietaire}, mandat n° {m.numero}</option>)}
                </select>
              </Champ>
            </div>
            <Bouton type="submit">Afficher</Bouton>
          </form>
        )}
      </header>

      {agence && aReaffecter && (
        <Message ton="alerte">
          {aReaffecter.nombre} dépense{aReaffecter.nombre > 1 ? "s" : ""} à réaffecter ({euros(aReaffecter.montant_cents)}) {aReaffecter.nombre > 1 ? "sont exclues" : "est exclue"} de ces rapports : saisie{aReaffecter.nombre > 1 ? "s" : ""} pour « Tous » avant la séparation des propriétaires, elle{aReaffecter.nombre > 1 ? "s ne sont" : " n'est"} imputée{aReaffecter.nombre > 1 ? "s" : ""} à aucun.
          {" "}<Link href="/depenses#a-reaffecter" className="font-semibold underline underline-offset-4">Les rattacher à un propriétaire ou à un logement</Link>
        </Message>
      )}

      {agence && erreurBilan && <Message ton="bloquant">Ce rapport n'a pas pu être calculé. Rechargez la page ; si le problème continue, contactez-nous.</Message>}

      {vueGlobale && rapportAgence && <VueGlobaleAgence rapport={rapportAgence} annee={annee} />}

      {vueGlobale ? null : vide ? (
        <Carte><p className="text-zinc">Aucun loyer encaissé ni dépense enregistrée en {annee}{mandat ? ` pour ${mandat.proprietaire}` : ""}.</p></Carte>
      ) : (
        <>
          {mandat && bilan.mandat && (
            <Partie titre={`${mandat.proprietaire}, mandat n° ${mandat.numero}`}>
              <p className="max-w-2xl text-[15px] text-zinc">Ce rapport ne contient que les {resume.nbLogements} logement{resume.nbLogements > 1 ? "s" : ""} de ce mandat, avec leurs loyers et leurs dépenses : rien d'un autre propriétaire, rien des frais propres de l'agence.</p>
              <dl className="chiffres mt-4 grid gap-x-10 gap-y-2 text-[15px] sm:grid-cols-2">
                <div><dt className="text-zinc">Honoraires de gestion facturés en {annee} (CRG validés)</dt><dd className="font-semibold">{resume.nbCrg === 0 ? "Aucun compte rendu validé" : `${euros(resume.honorairesHtCents)} HT, TVA ${euros(resume.tvaCents)}, soit ${euros(resume.honorairesTtcCents)} TTC`}</dd></div>
                <div><dt className="text-zinc">Taux du mandat</dt><dd className="font-semibold">{bilan.mandat.taux_honoraires} % HT, TVA {bilan.mandat.taux_tva} %</dd></div>
              </dl>
              {resume.nbCrg > 0 && <p className="mt-3 max-w-2xl text-[15px] text-zinc">Ces honoraires ne sont pas retranchés des chiffres fiscaux ci-dessous : leur traitement dans la déclaration de ce propriétaire est à voir avec son conseiller.</p>}
            </Partie>
          )}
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
              <p className="mt-4 text-[15px] text-zinc">{agence ? "Dépenses de ce propriétaire qu'aucun de ses logements en gestion ne peut recevoir" : "Dépenses sans logement précisé"} : {sansLogement.map(([code, cents]) => `${libelleCategorie(code).toLowerCase()} ${euros(cents)}`).join(", ")}. {agence ? "Elles figurent dans son compte rendu de gestion, mais pas dans le calcul par logement ci-dessous." : "Aucun logement en gestion ne peut les recevoir : elles n'entrent pas dans les calculs ci-dessous."}</p>
            )}
            {reparties > 0 && (
              <p className="mt-4 max-w-2xl text-[15px] text-zinc">{agence
                ? `Les dépenses rattachées à ce propriétaire (son mandat) ou à un de ses immeubles (${euros(reparties)} en ${annee}) sont réparties entre ses seuls logements : à parts égales, ou au prorata du prix d'achat ou de la surface quand ils sont tous renseignés. Elles sont comprises dans les colonnes de dépenses ci-dessus.`
                : `Les dépenses saisies pour « Tous » (${euros(reparties)} en ${annee}) sont réparties entre vos logements en gestion : à parts égales, ou au prorata du prix d'achat ou de la surface quand ils sont tous renseignés. Elles sont comprises dans les colonnes de dépenses ci-dessus.`}</p>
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

      {!vide && !vueGlobale && (
        <Partie titre="Récapitulatif annuel">
          <p className="max-w-2xl text-[15px] text-zinc">{mandat ? `Un PDF de ${annee} pour ${mandat.proprietaire} : loyers, charges et dépenses de ses seuls logements, et les chiffres pour sa déclaration de revenus. À lui remettre ou à garder dans son dossier.` : `Un PDF de ${annee} : loyers, charges et dépenses par logement, et les chiffres pour votre déclaration de revenus. À garder, ou à remettre à votre comptable.`}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a href={`/rapports/recapitulatif?${requete(annee)}`} className="inline-flex min-h-11 items-center rounded-full bg-email-pale px-5 text-[15px] font-semibold text-email hover:bg-email hover:text-white">Télécharger le récapitulatif {annee}<span className="sr-only"> (PDF)</span></a>
            {agence && <a href={`/rapports/csv?${requete(annee)}`} className="inline-flex min-h-11 items-center rounded-full bg-email-pale px-5 text-[15px] font-semibold text-email hover:bg-email hover:text-white">Télécharger le rapport {annee}<span className="sr-only"> (tableur CSV)</span></a>}
          </div>
        </Partie>
      )}
      {vueGlobale && (
        <Partie titre="Vue globale en tableur">
          <p className="max-w-2xl text-[15px] text-zinc">Un fichier de {annee} : une ligne par mandat (loyers encaissés, dépenses du propriétaire, honoraires HT, TVA), puis les frais propres de l'agence. Le récapitulatif PDF se télécharge propriétaire par propriétaire.</p>
          <a href={`/rapports/csv?annee=${annee}`} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-email-pale px-5 text-[15px] font-semibold text-email hover:bg-email hover:text-white">Télécharger la vue globale {annee}<span className="sr-only"> (tableur CSV)</span></a>
        </Partie>
      )}

      <Partie titre="Export comptable">
        {exportOuvert ? (
          <>
            <p className="max-w-2xl text-[15px] text-zinc">Toutes les écritures validées de {annee}, dans un fichier lisible par un tableur ou par votre comptable.{agence ? " C'est la comptabilité de l'agence, tous propriétaires confondus (fonds mandants compris) : pour un propriétaire seul, utilisez son rapport ci-dessus." : ""}</p>
            <a href={`/rapports/export?annee=${annee}`} className="mt-4 inline-flex rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">Télécharger les écritures de {annee}<span className="sr-only"> (CSV)</span></a>
          </>
        ) : (
          <p className="max-w-2xl text-[15px] text-zinc">L'export des écritures fait partie des offres Plus et Pro Agence. <Link href="/abonnement" className="font-semibold text-email underline-offset-4 hover:underline">Voir les offres</Link></p>
        )}
      </Partie>
    </div>
  );
}

function VueGlobaleAgence({ rapport, annee }: { rapport: RapportAgence; annee: number }) {
  const t = totauxAgence(rapport);
  const vide = rapport.mandats.length === 0;
  return (
    <>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[["Encaissé pour compte de tiers", t.encaisseTiersCents, "Loyers et charges reçus des locataires de vos mandats, en " + annee + "."],
          ["Dépenses des propriétaires", t.depensesProprietairesCents, "Payées sur leurs fonds, hors charges récupérables."],
          ["Honoraires HT facturés", t.honorairesHtCents, `${t.nbCrg} compte${t.nbCrg > 1 ? "s" : ""} rendu${t.nbCrg > 1 ? "s" : ""} de gestion validé${t.nbCrg > 1 ? "s" : ""}.`],
          ["TVA sur honoraires", t.tvaCents, `Soit ${euros(t.honorairesTtcCents)} TTC.`]].map(([libelle, cents, aide]) => (
          <Carte key={libelle as string} className="p-5!">
            <dt className="text-[15px] text-zinc">{libelle}</dt>
            <dd className="chiffres mt-1 text-[28px] font-semibold">{euros(cents as number)}</dd>
            <dd className="mt-1 text-sm text-zinc">{aide}</dd>
          </Carte>
        ))}
      </dl>
      <Partie titre={`Par propriétaire, en ${annee}`}>
        {vide ? <p className="text-zinc">Aucun mandat en vigueur en {annee}.</p> : (
          <div className="relative overflow-x-auto">
            <table className="chiffres w-full min-w-[44rem] text-[15px]">
              <thead><tr className="border-b border-filet text-left text-sm text-zinc">
                <th scope="col" className="py-2 pr-4 font-medium">Propriétaire</th><th scope="col" className="py-2 pr-4 text-right font-medium">Encaissé</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">Dépenses</th><th scope="col" className="py-2 pr-4 text-right font-medium">Honoraires HT</th>
                <th scope="col" className="py-2 text-right font-medium">TVA</th>
              </tr></thead>
              <tbody className="divide-y divide-filet">
                {rapport.mandats.map((m) => (
                  <tr key={m.mandat_id}>
                    <th scope="row" className="py-3 pr-4 text-left font-semibold">
                      <Link href={`/rapports?annee=${annee}&mandat=${m.mandat_id}`} className="underline-offset-4 hover:underline">{m.proprietaire}</Link>
                      <span className="block text-xs font-normal text-zinc">Mandat n° {m.numero}, {m.nb_logements} logement{m.nb_logements > 1 ? "s" : ""}</span>
                    </th>
                    <td className="py-3 pr-4 text-right">{euros(m.loyers_cents + m.charges_cents)}</td><td className="py-3 pr-4 text-right">{euros(m.depenses_proprietaire_cents)}</td>
                    <td className="py-3 pr-4 text-right">{m.nb_crg ? euros(m.honoraires_ht_cents) : <span className="text-zinc">aucun CRG</span>}</td><td className="py-3 text-right">{m.nb_crg ? euros(m.tva_cents) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-4 max-w-2xl text-[15px] text-zinc">Les honoraires et la TVA sont ceux des comptes rendus de gestion validés dont la période se termine en {annee} : tant qu'un compte rendu n'est pas validé, ses honoraires ne figurent pas ici. La TVA déductible sur les frais de l'agence n'est pas suivie dans Collab : elle n'est pas calculée.</p>
      </Partie>
      <Partie titre="Frais propres de l'agence">
        {t.fraisAgenceCents === 0 ? <p className="text-[15px] text-zinc">Aucun frais propre à l'agence enregistré en {annee}.</p> : (
          <>
            <p className="chiffres text-[15px]">Total : <strong>{euros(t.fraisAgenceCents)}</strong></p>
            <ul className="chiffres mt-2 text-[15px] text-zinc">{Object.entries(rapport.frais_agence).map(([code, cents]) => <li key={code}>{libelleCategorie(code)} : {euros(cents)}</li>)}</ul>
          </>
        )}
        <p className="mt-3 max-w-2xl text-[15px] text-zinc">Ces frais sont ceux de l'agence : ils ne sont imputés à aucun propriétaire et n'entrent dans aucun compte rendu de gestion.</p>
        {rapport.hors_mandat.nb_logements > 0 && <p className="mt-3 max-w-2xl text-[15px] text-zinc">{rapport.hors_mandat.nb_logements} logement{rapport.hors_mandat.nb_logements > 1 ? "s" : ""} du compte ne {rapport.hors_mandat.nb_logements > 1 ? "sont" : "est"} sous aucun mandat ({euros(rapport.hors_mandat.loyers_cents + rapport.hors_mandat.charges_cents)} encaissés) : ce ne sont pas des fonds de tiers, ils ne figurent pas dans le total ci-dessus.</p>}
      </Partie>
    </>
  );
}
