import { notFound } from "next/navigation";
import { Formulaire } from "@/components/formulaires";
import { Carte, Champ, Etat, Partie, classeSaisie } from "@/components/ui";
import { enregistrerIbanProprietaire } from "@/lib/actions-banque";
import { creerMandat, rattacherLot } from "@/lib/actions-pro";
import { creerAccesProprietaire, revoquerAccesProprietaire } from "@/lib/actions-proprietaire";
import { taux } from "@/lib/crg";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Mandats" };

type Mandat = { id: string; numero: number; date_debut: string; taux_honoraires: number; proprietaires: { id: string; civilite: string | null; prenom: string; nom: string; email: string | null; iban_fin: string | null } };
type LotCourt = { id: string; designation: string; mandat_id: string | null; est_demo: boolean };
const nomProprietaire = (p: Mandat["proprietaires"]) => [p.civilite, p.prenom, p.nom].filter(Boolean).join(" ");

export default async function Mandats() {
  const c = await contexte();
  if (c.plan.edition !== "pro") notFound();
  const supabase = await supabaseServeur();
  const [{ data: m }, { data: l }, { data: b }, { data: avecAcces }] = await Promise.all([
    supabase.from("mandats").select("id, numero, date_debut, taux_honoraires, proprietaires(id, civilite, prenom, nom, email, iban_fin)").eq("organisation_id", c.organisation.id).order("numero"),
    supabase.from("lots").select("id, designation, mandat_id, est_demo").eq("organisation_id", c.organisation.id).order("created_at"),
    supabase.from("baux").select("lot_id").eq("organisation_id", c.organisation.id),
    supabase.rpc("proprietaires_avec_acces", { p_org: c.organisation.id }),
  ]);
  const accesActifs = new Set((avecAcces ?? []) as string[]);
  const mandats = (m ?? []) as unknown as Mandat[];
  const lots = ((l ?? []) as LotCourt[]).filter((x) => !x.est_demo);
  const loues = new Set((b ?? []).map((x) => x.lot_id as string));
  const libres = lots.filter((x) => !x.mandat_id && !loues.has(x.id));
  const gerer = peutGerer(c.role);

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Mandats</h1>
        <p className="mt-2 text-lg text-zinc">
          {mandats.length === 0 ? "Aucun mandat de gestion pour l'instant." : `${mandats.length} mandat${mandats.length > 1 ? "s" : ""} au registre.`}
        </p>
      </header>

      {mandats.length > 0 && (
        <Partie titre="Registre des mandats" nue>
          <ul className="space-y-4">
            {mandats.map((x) => {
              const siens = lots.filter((lot) => lot.mandat_id === x.id);
              return (
                <li key={x.id}>
                  <Carte className="grid gap-x-10 gap-y-4 lg:grid-cols-[1fr_1fr]">
                    <div>
                      <h3 className="flex flex-wrap items-center gap-3 text-xl font-semibold">{nomProprietaire(x.proprietaires)}<Etat ton="marque">Mandat n° {x.numero}</Etat></h3>
                      <p className="mt-1 text-[15px] text-zinc">
                        Depuis le {dateLongue(x.date_debut)}. Honoraires : {taux(x.taux_honoraires)} % HT des encaissements.
                      </p>
                      <p className="mt-2 text-[15px]">{x.proprietaires.iban_fin ? `Reversements sur l'IBAN se terminant par ${x.proprietaires.iban_fin}.` : "IBAN du propriétaire à renseigner pour ses virements."}</p>
                      <p className="mt-2 text-[15px]">{siens.length ? `Logements : ${siens.map((s) => s.designation).join(", ")}.` : "Aucun logement rattaché."}</p>
                    </div>
                    <div className="space-y-5">
                    {gerer && (
                      <Formulaire action={enregistrerIbanProprietaire} envoyer="Enregistrer l'IBAN" className="flex flex-wrap items-end gap-3 space-y-0!">
                        <input type="hidden" name="proprietaire" value={x.proprietaires.id} />
                        <Champ libelle={`IBAN du propriétaire, mandat n° ${x.numero}`}><input name="iban" required autoComplete="off" className={classeSaisie} /></Champ>
                      </Formulaire>
                    )}
                    {gerer && (
                      <div className="rounded-2xl bg-lave p-4">
                        <h4 className="font-semibold">Espace en ligne du propriétaire</h4>
                        <p className="mt-1 text-[15px] text-zinc">
                          {accesActifs.has(x.proprietaires.id)
                            ? "Un lien est actif : il voit ses logements, ses loyers et ses comptes rendus de gestion. Un nouveau lien remplace le précédent."
                            : "Donnez-lui un lien personnel : il suit ses logements, ses loyers et télécharge ses comptes rendus de gestion, sans compte ni mot de passe."}
                        </p>
                        <Formulaire action={creerAccesProprietaire} envoyer={accesActifs.has(x.proprietaires.id) ? "Créer un nouveau lien" : "Créer le lien"} className="mt-3">
                          <input type="hidden" name="proprietaire" value={x.proprietaires.id} />
                          {x.proprietaires.email && (
                            <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" name="envoyer" defaultChecked className="h-4 w-4 accent-email" />Envoyer le lien à {x.proprietaires.email}<span className="sr-only"> (mandat n° {x.numero})</span></label>
                          )}
                        </Formulaire>
                        {accesActifs.has(x.proprietaires.id) && (
                          <form action={revoquerAccesProprietaire} className="mt-2"><input type="hidden" name="proprietaire" value={x.proprietaires.id} />
                            <button className="min-h-11 rounded-full px-3 text-[15px] font-semibold text-tampon hover:bg-tampon-pale">Révoquer le lien<span className="sr-only"> de {nomProprietaire(x.proprietaires)}</span></button></form>
                        )}
                      </div>
                    )}
                    {gerer && libres.length > 0 && (
                      <Formulaire action={rattacherLot} envoyer="Rattacher ce logement" className="flex flex-wrap items-end gap-3 space-y-0!">
                        <input type="hidden" name="mandat" value={x.id} />
                        <Champ libelle={`Logement à rattacher au mandat n° ${x.numero}`}>
                          <select name="lot" className={classeSaisie} defaultValue="">
                            <option value="" disabled>Choisir…</option>
                            {libres.map((s) => <option key={s.id} value={s.id}>{s.designation}</option>)}
                          </select>
                        </Champ>
                      </Formulaire>
                    )}
                    </div>
                  </Carte>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 px-1 text-[15px] text-zinc">Un logement se rattache à son mandat avant sa première location : sa comptabilité en dépend.</p>
        </Partie>
      )}

      {gerer && (
        <Partie titre="Ajouter un mandat" id="ajouter">
          <Formulaire action={creerMandat} envoyer="Inscrire le mandat au registre" className="max-w-2xl">
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Prénom du propriétaire"><input name="prenom" className={classeSaisie} /></Champ>
              <Champ libelle="Nom ou raison sociale"><input name="nom" required className={classeSaisie} /></Champ>
            </div>
            <Champ libelle="Adresse e-mail du propriétaire" aide="Elle servira à lui envoyer ses comptes rendus de gestion."><input name="email" type="email" className={classeSaisie} /></Champ>
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Prise d'effet du mandat"><input name="date_debut" type="date" required defaultValue={aujourdhuiParis()} className={classeSaisie} /></Champ>
              <Champ libelle="Honoraires de gestion (% HT)" aide="Pourcentage hors taxes des loyers et charges encaissés. Les dépôts de garantie n'entrent pas dans le calcul. La TVA à 20 % s'ajoute.">
                <input name="taux" inputMode="decimal" required placeholder="7" className={classeSaisie} />
              </Champ>
            </div>
          </Formulaire>
        </Partie>
      )}
    </div>
  );
}
