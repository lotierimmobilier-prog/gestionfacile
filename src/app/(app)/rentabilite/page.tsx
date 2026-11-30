import Link from "next/link";
import { Formulaire } from "@/components/formulaires";
import { adresseDe, STATUTS } from "@/components/logements";
import { Bouton, Carte, Champ, Etat, Message, Partie, classeSaisie } from "@/components/ui";
import { enregistrerCredit, supprimerCredit } from "@/lib/actions-credit";
import { euros } from "@/lib/argent";
import { amortissement, mensualiteCents, restantDuAu, totauxCredit } from "@/lib/credit";
import { aujourdhuiParis, dateLongue, moisAnnee } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { lireBilan, lireDepensesReparties } from "@/lib/bilan";
import { totauxDepenses } from "@/lib/fiscal";
import { estActif, lotsASaisir } from "@/lib/lots-actifs";
import { calculerRentabilite, depensesDuMois, pourcentLisible, type BailRentabilite } from "@/lib/rentabilite";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Rentabilité" };

type LotLu = { id: string; designation: string; adresse: string | null; code_postal: string | null; ville: string | null; prix_achat_cents: number | null; statut: string };
type CreditLu = { lot_id: string; banque: string | null; capital_cents: number; taux_bp: number; duree_mois: number; date_debut: string; assurance_mensuelle_cents: number };

/** Les 12 derniers mois, du plus ancien au mois en cours (« 2026-01 » … « 2026-12 »). */
function derniersMois(): string[] {
  const [a, m] = aujourdhuiParis().split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(a, m - 1 - (11 - i), 1)).toISOString().slice(0, 7));
}
const signe = (cents: number) => (cents < 0 ? `−${euros(-cents)}` : euros(cents));

export default async function Rentabilite({ searchParams }: { searchParams: Promise<{ lot?: string }> }) {
  const c = await contexte();
  const { lot: lotDemande } = await searchParams;
  const supabase = await supabaseServeur();
  const mois = derniersMois();
  const debut = `${mois[0]}-01`, annee = Number(aujourdhuiParis().slice(0, 4)), gerer = peutGerer(c.role);
  const [{ data: lotsLus }, { data: creditsLus }, { data: pays }, depenses, { bilan: bilanLu }, { data: bauxLus }] = await Promise.all([
    supabase.from("lots").select("id, designation, adresse, code_postal, ville, prix_achat_cents, statut").eq("organisation_id", c.organisation.id).eq("est_demo", false).order("designation"),
    supabase.from("credits_immobiliers").select("lot_id, banque, capital_cents, taux_bp, duree_mois, date_debut, assurance_mensuelle_cents").eq("organisation_id", c.organisation.id),
    supabase.from("paiements").select("date_paiement, montant_cents, baux!inner(lot_id)").eq("organisation_id", c.organisation.id).eq("objet", "loyer").eq("origine", "encaissement").is("annule_le", null).gte("date_paiement", debut),
    lireDepensesReparties(supabase, c.organisation.id, debut, aujourdhuiParis()),
    lireBilan(supabase, c.organisation.id, annee),
    supabase.from("baux").select("lot_id, date_debut, date_fin, loyer_cents").eq("organisation_id", c.organisation.id).eq("est_demo", false).lte("date_debut", `${annee}-12-31`).or(`date_fin.is.null,date_fin.gte.${annee}-01-01`),
  ]);
  const lots = (lotsLus ?? []) as LotLu[];
  const credits = new Map(((creditsLus ?? []) as CreditLu[]).map((x) => [x.lot_id, x]));
  const choisi = lots.find((l) => l.id === lotDemande) ?? null;
  const dansLeChoix = (lotId: string | null) => !choisi || lotId === choisi.id;
  const bilan = bilanLu ?? { annee, lots: [], depenses_sans_logement: {} };
  const bauxDuLot = (lotId: string): BailRentabilite[] => ((bauxLus ?? []) as (BailRentabilite & { lot_id: string })[]).filter((b) => b.lot_id === lotId);
  // Un logement vendu ou sorti de gestion n'est plus proposé dans le menu, ni pour un nouveau crédit ; son historique reste visible (adresse de la page, crédit existant, loyers ou dépenses de l'année).
  const lotsMenu = lotsASaisir(lots, choisi?.id);
  const lotsAffiches = lots.filter((l) => estActif(l.statut) || l.id === choisi?.id || credits.has(l.id) || bilan.lots.some((x) => x.lot_id === l.id));
  const lotsAvecCredit = new Set(credits.keys());

  // Mois par mois : ce qui est entré, ce qui est sorti, la mensualité du crédit, et ce qu'il reste.
  const parMois = mois.map((m) => {
    const encaisse = ((pays ?? []) as unknown as { date_paiement: string; montant_cents: number; baux: { lot_id: string } }[]).filter((p) => p.date_paiement.startsWith(m) && dansLeChoix(p.baux.lot_id)).reduce((s, p) => s + p.montant_cents, 0);
    // La mensualité du crédit contient déjà les intérêts : ceux saisis en dépense pour un logement à crédit ne sont pas comptés une seconde fois.
    const { totalCents: depensesMois, interetsIgnoresCents } = depensesDuMois(depenses, m, lotsAvecCredit, dansLeChoix);
    const credit = [...credits.entries()].filter(([lotId]) => dansLeChoix(lotId)).reduce((s, [, k]) => {
      const l = amortissement({ capitalCents: k.capital_cents, tauxBp: k.taux_bp, dureeMois: k.duree_mois, dateDebut: k.date_debut, assuranceMensuelleCents: k.assurance_mensuelle_cents }).find((x) => x.mois === m);
      return s + (l?.totalCents ?? 0);
    }, 0);
    return { m, encaisse, depenses: depensesMois, interetsIgnoresCents, credit, flux: encaisse - depensesMois - credit };
  });
  const total = parMois.reduce((t, x) => ({ encaisse: t.encaisse + x.encaisse, depenses: t.depenses + x.depenses, credit: t.credit + x.credit, flux: t.flux + x.flux, interets: t.interets + x.interetsIgnoresCents }), { encaisse: 0, depenses: 0, credit: 0, flux: 0, interets: 0 });
  const moisCourant = aujourdhuiParis().slice(0, 7);

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Rentabilité</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Mois par mois : ce que vos logements encaissent, ce qu'ils coûtent, la mensualité de votre crédit, et ce qu'il vous reste. Indiquez votre crédit sur chaque logement pour obtenir son tableau d'amortissement.</p>
      </header>

      <Partie titre="Mois par mois, sur 12 mois">
        <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
          <Champ libelle="Logement">
            <select name="lot" defaultValue={choisi?.id ?? ""} className={classeSaisie}>
              <option value="">Tous les logements</option>
              {lotsMenu.map((l) => <option key={l.id} value={l.id}>{l.designation}</option>)}
            </select>
          </Champ>
          <Bouton ton="contour">Afficher</Bouton>
        </form>
        <div className="overflow-x-auto rounded-(--radius-carte) border border-filet bg-page">
          <table className="chiffres w-full min-w-[34rem] text-[15px]">
            <caption className="sr-only">Rentabilité mois par mois</caption>
            <thead><tr className="border-b border-filet text-left text-zinc">
              <th scope="col" className="px-4 py-3 font-medium">Mois</th><th scope="col" className="px-3 py-3 text-right font-medium">Encaissé</th>
              <th scope="col" className="px-3 py-3 text-right font-medium">Dépenses</th><th scope="col" className="px-3 py-3 text-right font-medium">Crédit</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Cash-flow</th>
            </tr></thead>
            <tbody>
              {parMois.map((x) => (
                <tr key={x.m} className={`border-b border-filet last:border-0 ${x.m === moisCourant ? "bg-email-pale" : ""}`}>
                  <th scope="row" className="px-4 py-2.5 text-left font-normal first-letter:uppercase">{moisAnnee(`${x.m}-01`)}{x.m === moisCourant ? " (en cours)" : ""}</th>
                  <td className="px-3 py-2.5 text-right">{euros(x.encaisse)}</td><td className="px-3 py-2.5 text-right">{x.depenses ? `−${euros(x.depenses)}` : "—"}</td>
                  <td className="px-3 py-2.5 text-right">{x.credit ? `−${euros(x.credit)}` : "—"}</td>
                  <td className={`px-4 py-2.5 text-right font-semibold ${x.flux < 0 ? "text-tampon" : ""}`}>{signe(x.flux)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="border-t border-filet font-semibold">
              <th scope="row" className="px-4 py-3 text-left">Total sur 12 mois</th><td className="px-3 py-3 text-right">{euros(total.encaisse)}</td>
              <td className="px-3 py-3 text-right">{total.depenses ? `−${euros(total.depenses)}` : "—"}</td><td className="px-3 py-3 text-right">{total.credit ? `−${euros(total.credit)}` : "—"}</td>
              <td className={`px-4 py-3 text-right ${total.flux < 0 ? "text-tampon" : ""}`}>{signe(total.flux)}</td>
            </tr></tfoot>
          </table>
        </div>
        <p className="mt-3 text-[15px] text-zinc">Encaissé = loyers et charges reçus. Dépenses = ce que vous avez payé (travaux, taxe foncière, assurance…). Crédit = capital, intérêts et assurance de l'emprunt. Le cash-flow est ce qu'il reste, en trésorerie, une fois tout payé : il peut être négatif tant que le crédit pèse plus que les loyers.</p>
        {total.interets > 0 && <p className="mt-2 text-[15px] text-zinc">Les {euros(total.interets)} d'intérêts d'emprunt saisis en dépenses pour un logement qui a un crédit ne sont pas retirés une seconde fois : la mensualité du crédit les contient déjà.</p>}
      </Partie>

      <Partie titre="Vos logements" nue>
        {lotsAffiches.length === 0 ? <Carte><p className="text-zinc">Ajoutez un logement depuis la page Biens pour suivre sa rentabilité.</p></Carte> : (
          <ul className="space-y-4">
            {lotsAffiches.map((l) => {
              const k = credits.get(l.id) ?? null;
              const ligneBilan = bilan.lots.find((x) => x.lot_id === l.id);
              const r = ligneBilan ? calculerRentabilite({ prixAchatCents: l.prix_achat_cents, loyersCents: ligneBilan.loyers_cents, depensesProprietaireCents: totauxDepenses(ligneBilan.depenses).proprietaire, baux: bauxDuLot(l.id), annee, aujourdhui: aujourdhuiParis() }) : null;
              const lignes = k ? amortissement({ capitalCents: k.capital_cents, tauxBp: k.taux_bp, dureeMois: k.duree_mois, dateDebut: k.date_debut, assuranceMensuelleCents: k.assurance_mensuelle_cents }) : [];
              const restant = k ? restantDuAu(lignes, moisCourant, k.capital_cents) : 0;
              const mensu = k ? mensualiteCents(k.capital_cents, k.taux_bp, k.duree_mois) + k.assurance_mensuelle_cents : 0;
              const t = lignes.length ? totauxCredit(lignes) : null;
              return (
                <li key={l.id}>
                  <Carte>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-xl font-semibold"><Link href={`/biens/${l.id}`} className="underline-offset-4 hover:text-email hover:underline">{l.designation}</Link></h3>
                        <p className="text-[15px] text-zinc">{adresseDe(l) || "Adresse à compléter"}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {!estActif(l.statut) && <Etat>{STATUTS[l.statut as keyof typeof STATUTS]?.libelle ?? l.statut}</Etat>}
                        {k ? <Etat ton="marque">Crédit en cours</Etat> : <Etat>Sans crédit</Etat>}
                      </div>
                    </div>
                    <dl className="chiffres mt-4 grid gap-x-8 gap-y-2 text-[15px] sm:grid-cols-2">
                      <div className="flex justify-between gap-4"><dt className="text-zinc">Prix d'achat</dt><dd>{l.prix_achat_cents ? euros(l.prix_achat_cents) : "à indiquer sur la fiche"}</dd></div>
                      <div className="flex justify-between gap-4"><dt className="text-zinc">Rentabilité brute {annee}</dt><dd>{r ? pourcentLisible(r.bruteDixiemes) : "—"}{r?.precision && <span className="block text-right text-xs text-zinc">{r.precision}</span>}</dd></div>
                      {r?.precision && r.bruteAnnualiseeDixiemes !== undefined && <div className="flex justify-between gap-4"><dt className="text-zinc">Rentabilité brute annualisée<span className="block text-xs">douze loyers du bail ÷ prix d'achat</span></dt><dd className="font-semibold">{pourcentLisible(r.bruteAnnualiseeDixiemes)}</dd></div>}
                      <div className="flex justify-between gap-4"><dt className="text-zinc">Rentabilité nette {annee}</dt><dd>{r ? pourcentLisible(r.netteDixiemes) : "—"}{r?.precision && <span className="block text-right text-xs text-zinc">{r.precision}</span>}</dd></div>
                      {k && <div className="flex justify-between gap-4"><dt className="text-zinc">Mensualité (assurance comprise)</dt><dd>{euros(mensu)}</dd></div>}
                      {k && <div className="flex justify-between gap-4"><dt className="text-zinc">Capital restant dû</dt><dd>{euros(restant)}</dd></div>}
                      {k && t && <div className="flex justify-between gap-4"><dt className="text-zinc">Coût total du crédit (intérêts et assurance)</dt><dd>{euros(t.interetsCents + t.assuranceCents)}</dd></div>}
                    </dl>
                    {k && <p className="mt-3 text-[15px]"><Link href={`/rentabilite/${l.id}`} className="font-semibold text-email underline-offset-4 hover:underline">Voir le tableau d'amortissement →</Link>
                      <span className="text-zinc"> · {euros(k.capital_cents)} à {(k.taux_bp / 100).toFixed(2).replace(".", ",")} % sur {Math.floor(k.duree_mois / 12)} an{k.duree_mois >= 24 ? "s" : ""}{k.duree_mois % 12 ? ` et ${k.duree_mois % 12} mois` : ""}, depuis le {dateLongue(k.date_debut)}</span></p>}
                    {gerer && (
                      <details className="mt-4 rounded-2xl bg-lave p-4" open={!k && lotsAffiches.length === 1}>
                        <summary className="min-h-11 cursor-pointer content-center font-semibold text-email">{k ? "Modifier le crédit" : "Renseigner mon crédit"}</summary>
                        <Formulaire key={`${l.id}-${k?.capital_cents}-${k?.taux_bp}-${k?.duree_mois}-${k?.date_debut}-${k?.assurance_mensuelle_cents}`} action={enregistrerCredit} envoyer="Enregistrer le crédit" className="mt-3 max-w-xl">
                          <input type="hidden" name="lot" value={l.id} />
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Champ libelle="Capital emprunté (€)"><input name="capital" inputMode="decimal" required defaultValue={k ? (k.capital_cents / 100).toFixed(2).replace(".", ",") : ""} placeholder="120000" className={classeSaisie} /></Champ>
                            <Champ libelle="Taux annuel (%)" aide="Hors assurance. Exemple : 3,5."><input name="taux" inputMode="decimal" required defaultValue={k ? String(k.taux_bp / 100).replace(".", ",") : ""} placeholder="3,5" className={classeSaisie} /></Champ>
                            <Champ libelle="Durée (années)"><input name="annees" type="number" min={0} max={40} required defaultValue={k ? Math.floor(k.duree_mois / 12) : ""} placeholder="20" className={classeSaisie} /></Champ>
                            <Champ libelle="Mois en plus"><input name="mois" type="number" min={0} max={11} defaultValue={k ? k.duree_mois % 12 : 0} className={classeSaisie} /></Champ>
                            <Champ libelle="Première mensualité"><input name="date_debut" type="date" required defaultValue={k?.date_debut ?? ""} className={classeSaisie} /></Champ>
                            <Champ libelle="Assurance par mois (€)" aide="0 si elle est comprise dans la mensualité."><input name="assurance" inputMode="decimal" defaultValue={k ? (k.assurance_mensuelle_cents / 100).toFixed(2).replace(".", ",") : ""} placeholder="25" className={classeSaisie} /></Champ>
                          </div>
                          <Champ libelle="Banque (facultatif)"><input name="banque" defaultValue={k?.banque ?? ""} className={classeSaisie} /></Champ>
                        </Formulaire>
                        {k && <form action={supprimerCredit} className="mt-2"><input type="hidden" name="lot" value={l.id} /><button className="min-h-11 rounded-full px-3 font-semibold text-tampon hover:bg-tampon-pale">Supprimer ce crédit<span className="sr-only"> de {l.designation}</span></button></form>}
                      </details>
                    )}
                  </Carte>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4"><Message ton="alerte">Simulation indicative : le tableau de votre banque fait foi. Frais de dossier, différé, taux révisable et remboursement anticipé ne sont pas pris en compte.</Message></div>
      </Partie>
    </div>
  );
}
