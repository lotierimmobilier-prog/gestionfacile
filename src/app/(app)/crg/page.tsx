import Link from "next/link";
import { notFound } from "next/navigation";
import { Formulaire } from "@/components/formulaires";
import { Bouton, Carte, Champ, Etat, Message, Partie, classeSaisie } from "@/components/ui";
import { annulerCrg, validerCrg } from "@/lib/actions-pro";
import { euros } from "@/lib/argent";
import { lignesCrg, type Crg, type SimulationCrg } from "@/lib/crg";
import { aujourdhuiParis, dateLongue, periodeLisible } from "@/lib/dates";
import { peutComptabiliser } from "@/lib/droits";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Comptes rendus de gestion" };

type Mandat = { id: string; numero: number; proprietaires: { civilite: string | null; prenom: string; nom: string } };
const nom = (p: Mandat["proprietaires"]) => [p.civilite, p.prenom, p.nom].filter(Boolean).join(" ");

/** Mois en cours : du premier jour à aujourd'hui (les encaissements du mois sont déjà saisis). */
function moisEnCours(): [string, string] {
  const jour = aujourdhuiParis();
  return [`${jour.slice(0, 7)}-01`, jour];
}

export default async function ComptesRendus({ searchParams }: { searchParams: Promise<{ mandat?: string; debut?: string; fin?: string }> }) {
  const c = await contexte();
  if (c.plan.edition !== "pro") notFound();
  const q = await searchParams;
  const supabase = await supabaseServeur();
  const [{ data: m }, { data: h }] = await Promise.all([
    supabase.from("mandats").select("id, numero, proprietaires(civilite, prenom, nom)").eq("organisation_id", c.organisation.id).order("numero"),
    supabase.from("crg").select("*").eq("organisation_id", c.organisation.id).order("numero", { ascending: false }),
  ]);
  const mandats = (m ?? []) as unknown as Mandat[];
  const historique = (h ?? []) as Crg[];
  const [debutDefaut, finDefaut] = moisEnCours();
  const valide = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
  const mandat = mandats.find((x) => x.id === q.mandat);
  const debut = valide(q.debut), fin = valide(q.fin);
  let s: SimulationCrg | null = null, refus: string | null = null;
  if (mandat && debut && fin) {
    const { data, error } = await supabase.rpc("simuler_crg", { p_mandat: mandat.id, p_debut: debut, p_fin: fin });
    if (error) refus = error.code?.startsWith("GF") ? error.message : "Le calcul n'a pas pu aboutir."; else s = data;
  }
  const comptable = peutComptabiliser(c.role);
  // Les encaissements ne comptent que sur les logements rattachés au mandat : sans eux, le compte rendu reste à zéro.
  let sansLogement = false;
  if (mandat && s) {
    const { count } = await supabase.from("lots").select("id", { count: "exact", head: true }).eq("organisation_id", c.organisation.id).eq("mandat_id", mandat.id).eq("est_demo", false);
    sansLogement = !count;
  }

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Comptes rendus de gestion</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Pour chaque mandat et chaque période : les loyers encaissés, vos honoraires, les dépenses payées, et ce qui revient au propriétaire.</p>
      </header>

      {mandats.length === 0 ? <Carte><p className="text-zinc">Inscrivez d'abord un mandat au registre pour établir un compte rendu.</p></Carte> : (
        <Partie titre="Préparer un compte rendu">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <Champ libelle="Mandat">
              <select name="mandat" className={classeSaisie} defaultValue={mandat?.id ?? mandats[0].id}>
                {mandats.map((x) => <option key={x.id} value={x.id}>n° {x.numero}, {nom(x.proprietaires)}</option>)}
              </select>
            </Champ>
            <Champ libelle="Encaissements du"><input name="debut" type="date" required defaultValue={debut ?? debutDefaut} className={classeSaisie} /></Champ>
            <Champ libelle="au"><input name="fin" type="date" required defaultValue={fin ?? finDefaut} className={classeSaisie} /></Champ>
            <Bouton ton="contour">Calculer le compte rendu</Bouton>
          </form>
          {refus && <div className="mt-5"><Message ton="bloquant">{refus}</Message></div>}
          {s && mandat && (
            <div className="mt-6 max-w-2xl space-y-5 border-t border-filet pt-6">
              <h3 className="text-xl font-semibold">{nom(mandat.proprietaires)}, {periodeLisible(debut!, fin!)}</h3>
              <dl className="chiffres grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5">
                {lignesCrg({ encaisseCents: s.encaisse_cents, honorairesHtCents: s.honoraires_ht_cents, tvaCents: s.tva_cents, depensesCents: s.depenses_cents, gliCents: s.gli_cents,
                  netCents: s.net_cents, tauxHonoraires: s.taux_honoraires, tauxTva: s.taux_tva }).map(([libelle, montant], i, toutes) => (
                  <div key={libelle} className={`col-span-2 grid grid-cols-subgrid ${i === toutes.length - 1 ? "border-t border-filet pt-2 font-semibold" : ""}`}>
                    <dt className={i === toutes.length - 1 ? "" : "text-zinc"}>{libelle}</dt><dd className="text-right">{montant}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-[15px] text-zinc">
                {s.encaissements.length} encaissement{s.encaissements.length > 1 ? "s" : ""}, {s.depenses.length} dépense{s.depenses.length > 1 ? "s" : ""}.
                {s.depots_garantie_cents > 0 && ` Dépôts de garantie reçus : ${euros(s.depots_garantie_cents)}, hors honoraires et hors reversement.`}
              </p>
              {sansLogement && (
                <Message ton="alerte">Aucun logement n'est rattaché à ce mandat : les loyers encaissés ne peuvent pas y figurer. <Link href={`/mandats/${mandat.id}`} className="font-semibold underline">Rattacher un logement depuis la fiche du mandat</Link>, puis recalculez.</Message>
              )}
              {s.net_cents < 0 && <Message ton="alerte">Le mandat est débiteur sur cette période : rien n'est reversé, le solde est reporté.</Message>}
              {comptable && (
                <Formulaire action={validerCrg} envoyer="Valider le compte rendu">
                  <input type="hidden" name="mandat" value={mandat.id} /><input type="hidden" name="debut" value={debut} /><input type="hidden" name="fin" value={fin} />
                </Formulaire>
              )}
            </div>
          )}
        </Partie>
      )}

      {historique.length > 0 && (
        <Partie titre="Comptes rendus établis">
          <ul className="divide-y divide-filet">
            {historique.map((x) => {
              const sonMandat = mandats.find((y) => y.id === x.mandat_id);
              return (
                <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3.5 first:pt-0 last:pb-0">
                  <div className={`min-w-0 flex-1 basis-64 ${x.statut === "annule" ? "text-zinc line-through" : ""}`}>
                    <h3 className="font-semibold">CRG n° {x.numero}, {sonMandat ? nom(sonMandat.proprietaires) : "mandat"}</h3>
                    <p className="chiffres text-sm text-zinc">Du {dateLongue(x.periode_debut)} au {dateLongue(x.periode_fin)}. Reversé : {euros(x.reversement_cents)}.</p>
                  </div>
                  {x.statut === "annule" ? <Etat>Annulé</Etat> : (
                    <>
                      <a href={`/crg/${x.id}`} target="_blank" rel="noopener" className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">
                        Compte rendu<span className="sr-only"> n° {x.numero} (PDF)</span>
                      </a>
                      {comptable && (
                        <form action={annulerCrg}>
                          <input type="hidden" name="crg" value={x.id} />
                          <button aria-label={`Annuler le CRG n° ${x.numero}`} className="rounded-full px-3 py-2 text-sm font-semibold text-tampon hover:bg-tampon-pale">Annuler</button>
                        </form>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </Partie>
      )}
    </div>
  );
}
