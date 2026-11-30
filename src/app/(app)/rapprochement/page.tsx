import Link from "next/link";
import { ChampFichier } from "@/components/champ-fichier";
import { ChoixPayeur } from "@/components/choix-payeur";
import { Formulaire } from "@/components/formulaires";
import { Bouton, Carte, Etat, Message, Partie, classeSaisie } from "@/components/ui";
import { deconnecterBanque, demarrerConnexionBancaire, synchroniserMaintenant } from "@/lib/actions-synchro";
import { etatConnexion, type CompteBanque } from "@/lib/open-banking";
import { listerBanques, synchroProposee } from "@/lib/open-banking-api";
import { ignorerLigne, importerReleve, rapprocherLesSurs, rapprocherLigne, reprendreLigne } from "@/lib/actions-rapprochement";
import { euros } from "@/lib/argent";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { lireCandidats, type LigneEnBase } from "@/lib/rapprochement";
import { TAILLE_MAX, organismeDuLibelle, paiementSemblable, proposer, type PaiementSaisi } from "@/lib/releve";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Rapprochement bancaire" };

const LIMITE = 200;

export default async function Rapprochement({ searchParams }: { searchParams: Promise<{ ok?: string; r?: string; faits?: string; echecs?: string; banque?: string }> }) {
  const q = await searchParams;
  const c = await contexte();
  const supabase = await supabaseServeur();
  const aujourdhui = aujourdhuiParis();
  const depuis = new Date(Date.UTC(+aujourdhui.slice(0, 4), +aujourdhui.slice(5, 7) - 1, +aujourdhui.slice(8, 10) - 150)).toISOString().slice(0, 10);
  const { data: administre } = await supabase.rpc("est_admin_plateforme");
  const synchro = synchroProposee(Boolean(administre));
  const [candidats, { data: a }, { data: t }, { data: r }, { data: pq }, { data: lies }, { data: offreSynchro }, { data: cx }] = await Promise.all([
    lireCandidats(c.organisation.id),
    supabase.from("releves_lignes").select("*").eq("organisation_id", c.organisation.id).eq("statut", "a_traiter").order("date_operation", { ascending: false }).limit(LIMITE),
    supabase.from("releves_lignes").select("*").eq("organisation_id", c.organisation.id).neq("statut", "a_traiter").order("traite_le", { ascending: false }).limit(30),
    supabase.from("releves_bancaires").select("id, nom_fichier, nb_importees, nb_doublons, created_at").eq("organisation_id", c.organisation.id).order("created_at", { ascending: false }).limit(5),
    supabase.from("paiements").select("id, bail_id, montant_cents, date_paiement").eq("organisation_id", c.organisation.id).eq("objet", "loyer").is("annule_le", null).gte("date_paiement", depuis).limit(2000),
    supabase.from("releves_lignes").select("paiement_id").eq("organisation_id", c.organisation.id).not("paiement_id", "is", null).limit(5000),
    supabase.rpc("a_fonctionnalite", { p_org: c.organisation.id, p_code: "synchro_bancaire" }),
    supabase.from("connexions_bancaires_visibles").select("*").eq("organisation_id", c.organisation.id).neq("statut", "revoquee").order("demandee_le", { ascending: false }),
  ]);
  const connexions = (cx ?? []) as { id: string; banque: string; statut: "en_attente" | "active" | "expiree" | "revoquee"; valide_jusqu_au: string; comptes: CompteBanque[]; derniere_synchro: string | null; derniere_erreur: string | null }[];
  // La liste des banques n'est demandée que si le bailleur peut s'en servir : jamais d'appel inutile à l'agrégateur.
  let banques: { nom: string }[] = [];
  if (synchro && offreSynchro && peutGerer(c.role)) { try { banques = await listerBanques("FR"); } catch { banques = []; } }
  const gerer = peutGerer(c.role);
  const aTraiter = (a ?? []) as LigneEnBase[], traitees = (t ?? []) as LigneEnBase[];
  const releves = (r ?? []) as { id: string; nom_fichier: string; nb_importees: number; nb_doublons: number; created_at: string }[];
  const noms = new Map(candidats.map((x) => [x.bailId, `${x.locataires}, ${x.designation}`]));
  const propositions = new Map(aTraiter.map((l) => [l.id, proposer({ date: l.date_operation, libelle: l.libelle, montantCents: l.montant_cents }, candidats)]));
  const saisis: PaiementSaisi[] = (pq ?? []).map((p) => ({ id: p.id as string, bailId: p.bail_id as string, montantCents: p.montant_cents as number, date: p.date_paiement as string }));
  const rattaches = new Set((lies ?? []).map((x) => x.paiement_id as string));
  const doublons = new Map(aTraiter.map((l) => [l.id, paiementSemblable({ date: l.date_operation, libelle: l.libelle, montantCents: l.montant_cents }, saisis, rattaches)]));
  // Une entrée qui ressemble à un paiement déjà saisi à la main ne part jamais dans le lot : elle se confirme à part.
  const sures = aTraiter.filter((l) => propositions.get(l.id)?.sur === "nom et montant" && !doublons.get(l.id)).length;

  return (
    <div className="space-y-8">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Rapprochement bancaire</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Déposez le relevé de votre compte : chaque virement reçu est rapproché du bon locataire, et le paiement s'enregistre.</p>
      </header>

      {q.banque === "ok" && <Message ton="ok">Banque connectée. Les entrées d'argent des 90 derniers jours sont à rapprocher ci-dessous.</Message>}
      {q.banque === "refusee" && <Message ton="alerte">Vous n'avez pas autorisé l'accès à votre compte : rien n'a été connecté.</Message>}
      {(q.banque === "lien" || q.banque === "erreur") && <Message ton="bloquant">La connexion n'a pas pu aboutir (lien expiré ou banque injoignable). Reprenez-la depuis le début.</Message>}
      {q.ok === "ligne" && <Message ton="ok">Paiement enregistré.</Message>}
      {q.ok === "lot" && (Number(q.faits) > 0
        ? <Message ton="ok">{Number(q.faits)} paiement{Number(q.faits) > 1 ? "s" : ""} enregistré{Number(q.faits) > 1 ? "s" : ""}.{Number(q.echecs) > 0 && ` ${Number(q.echecs)} n'ont pas pu l'être.`}</Message>
        : <Message ton="alerte">Aucune entrée ne correspond avec certitude. Rapprochez-les une par une ci-dessous.</Message>)}

      {synchro && (
        <Partie titre="Synchronisation automatique de votre banque" id="synchro">
          {!offreSynchro ? (
            <p className="max-w-2xl text-[15px] text-zinc">La lecture automatique de votre compte, sans fichier à déposer, fait partie des offres Plus et Pro Agence. <Link href="/abonnement" className="font-semibold text-email underline-offset-4 hover:underline">Voir les offres</Link></p>
          ) : (
            <>
              <p className="max-w-2xl text-[15px] text-zinc">Votre banque vous demande une autorisation en ligne, valable plusieurs mois (la durée est fixée par votre banque, six mois au plus) ; ensuite, les virements reçus arrivent chaque nuit dans « À rapprocher ». Nous ne pouvons que <strong>lire</strong> les opérations : aucun mouvement n'est possible, et vous pouvez retirer votre accord à tout moment, ici ou sur <a href="https://enablebanking.com/data-sharing-consents/" rel="noopener" className="font-semibold text-email underline-offset-4 hover:underline">la page de gestion des consentements</a>.</p>
              {connexions.length > 0 && (
                <ul className="mt-5 divide-y divide-filet">
                  {connexions.map((x) => {
                    const e = etatConnexion(x, new Date(aujourdhui + "T12:00:00Z"));
                    return (
                      <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                        <div className="min-w-0 flex-1 basis-64">
                          <p className="font-semibold">{x.banque} <Etat ton={e.ton}>{e.libelle}</Etat></p>
                          <p className="text-sm text-zinc">
                            {x.comptes.map((k) => `${k.nom ?? "Compte"}${k.iban_fin ? ` (IBAN se terminant par ${k.iban_fin})` : ""}`).join(", ") || "Comptes en cours de lecture"}.
                            {x.derniere_synchro ? ` Dernière lecture le ${dateLongue(x.derniere_synchro.slice(0, 10))}.` : ""} Autorisation valable jusqu'au {dateLongue(x.valide_jusqu_au.slice(0, 10))}.{x.derniere_erreur ? ` ${x.derniere_erreur}` : ""}
                          </p>
                        </div>
                        {gerer && x.statut === "active" && (
                          <Formulaire action={synchroniserMaintenant} envoyer="Lire maintenant" className="space-y-0!"><input type="hidden" name="connexion" value={x.id} /></Formulaire>
                        )}
                        {gerer && x.statut !== "en_attente" && (
                          <form action={deconnecterBanque}><input type="hidden" name="connexion" value={x.id} />
                            <button className="min-h-11 rounded-full px-3 text-[15px] font-semibold text-tampon hover:bg-tampon-pale">Déconnecter<span className="sr-only"> {x.banque}</span></button></form>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {gerer && (
                <Formulaire action={demarrerConnexionBancaire} envoyer={connexions.some((x) => etatConnexion(x, new Date(aujourdhui + "T12:00:00Z")).renouveler) ? "Renouveler l'autorisation" : "Connecter ma banque"} className="mt-6 max-w-xl border-t border-filet pt-5">
                  <label className="block text-[15px] font-semibold">Votre banque
                    {banques.length > 0 ? (
                      <select name="banque" required defaultValue="" className={`${classeSaisie} mt-1 block`}>
                        <option value="" disabled>Choisir votre banque…</option>
                        {banques.map((b) => <option key={b.nom} value={b.nom}>{b.nom}</option>)}
                      </select>
                    ) : <input name="banque" required placeholder="Nom de votre banque" className={`${classeSaisie} mt-1 block`} />}
                  </label>
                </Formulaire>
              )}
            </>
          )}
        </Partie>
      )}

      {gerer && (
        <Partie titre="Déposer un relevé">
          <Formulaire action={importerReleve} envoyer="Importer le relevé" className="max-w-2xl">
            <p className="text-[15px] text-zinc">
              Sur le site de votre banque, téléchargez les opérations de votre compte au format <strong>CSV</strong>, <strong>OFX</strong>, <strong>QIF</strong> ou <strong>CAMT.053</strong>, puis déposez le fichier ici.
              Seules les entrées d'argent sont retenues. Le fichier n'est pas conservé, et un relevé déposé deux fois ne crée aucun doublon.
            </p>
            <ChampFichier nom="fichier" libelle="Fichier du relevé" accept=".csv,.ofx,.qfx,.qif,.xml,.txt,text/csv,application/xml,text/xml" maxOctets={TAILLE_MAX} className={classeSaisie} />
          </Formulaire>
          {releves.length > 0 && (
            <ul className="mt-6 space-y-1 border-t border-filet pt-4 text-[15px] text-zinc">
              {releves.map((x) => <li key={x.id}>{x.nom_fichier}, déposé le {dateLongue(x.created_at.slice(0, 10))} : {x.nb_importees} entrée{x.nb_importees > 1 ? "s" : ""}{x.nb_doublons > 0 && `, ${x.nb_doublons} déjà connue${x.nb_doublons > 1 ? "s" : ""}`}.</li>)}
            </ul>
          )}
        </Partie>
      )}

      <Partie titre={`À rapprocher${aTraiter.length ? ` (${aTraiter.length}${aTraiter.length === LIMITE ? " ou plus" : ""})` : ""}`} id="a-traiter">
        {aTraiter.length === 0 ? <p className="text-zinc">Rien à rapprocher. Déposez un relevé pour commencer.</p> : (
          <>
            {gerer && sures > 0 && (
              <form action={rapprocherLesSurs} className="mb-6 space-y-4 rounded-2xl bg-lave p-5">
                <p className="text-[15px]"><strong>{sures} entrée{sures > 1 ? "s correspondent" : " correspond"} sans doute possible</strong> : le nom du locataire figure dans le libellé et la somme est celle de son loyer ou de ce qu'il doit. Vous pouvez toutes les valider d'un clic.</p>
                <Bouton type="submit">{`Rapprocher les ${sures} entrée${sures > 1 ? "s" : ""} certaine${sures > 1 ? "s" : ""}`}</Bouton>
              </form>
            )}
            <ul className="divide-y divide-filet">
              {aTraiter.map((l) => {
                const p = propositions.get(l.id) ?? null, dbl = doublons.get(l.id) ?? null;
                return (
                  <li key={l.id} className="space-y-3 py-5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="chiffres flex flex-wrap items-baseline gap-x-3 text-lg font-semibold">{euros(l.montant_cents)} <span className="text-[15px] font-normal text-zinc">le {dateLongue(l.date_operation)}</span></p>
                      <p className="mt-0.5 max-w-3xl break-words text-[15px] text-zinc">{l.libelle || "Sans libellé"}</p>
                      {dbl && <p className="mt-1"><Etat ton="alerte">Peut-être déjà saisi à la main</Etat> <span className="text-sm text-zinc">Un paiement de {euros(dbl.montantCents)} est enregistré le {dateLongue(dbl.date)} pour {noms.get(dbl.bailId) ?? "une location"}.</span></p>}
                      {p && !dbl && <p className="mt-1"><Etat ton={p.sur === "nom et montant" ? "ok" : "alerte"}>{p.sur === "nom et montant" ? "Correspondance sûre" : p.sur === "aide" ? "Correspond à l'aide au logement prévue" : p.sur === "nom" ? "Le nom correspond, pas le montant" : "Le montant correspond, pas le nom"}</Etat></p>}
                    </div>
                    {gerer && (
                      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
                        {/* Une clé propre à chaque entrée : l'état du formulaire (bouton « Un instant… », message) ne passe jamais d'une ligne à l'autre. */}
                        <Formulaire key={`${l.id}-${p?.bailId ?? ""}-${p?.sur ?? ""}`} action={rapprocherLigne} envoyer="Rapprocher" className="flex flex-wrap items-end gap-3 space-y-0!">
                          <input type="hidden" name="ligne" value={l.id} />
                          <select name="bail" aria-label={`Location pour ${euros(l.montant_cents)} du ${dateLongue(l.date_operation)}`} defaultValue={p?.bailId ?? ""} className={`${classeSaisie} w-full max-w-72`}>
                            <option value="">Choisir la location…</option>
                            {candidats.map((x) => <option key={x.bailId} value={x.bailId}>{x.locataires}, {x.designation}</option>)}
                          </select>
                          <ChoixPayeur initial={organismeDuLibelle(l.libelle) ?? "locataire"} intitule={`${euros(l.montant_cents)} du ${dateLongue(l.date_operation)}`} />
                          {dbl && <label className="flex basis-full items-start gap-2 text-sm"><input type="checkbox" name="forcer" className="mt-0.5 h-4 w-4 accent-(--color-email)" /><span>C'est un autre paiement</span></label>}
                        </Formulaire>
                        <form action={ignorerLigne}><input type="hidden" name="ligne" value={l.id} />
                          <button className="min-h-12 rounded-full px-4 text-[15px] font-semibold text-zinc hover:bg-zinc-pale">Ignorer<span className="sr-only"> cette entrée de {euros(l.montant_cents)}</span></button></form>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Partie>

      {traitees.length > 0 && (
        <Partie titre="Déjà traitées" id="traitees">
          <ul className="divide-y divide-filet text-[15px]">
            {traitees.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
                <p className="chiffres min-w-0 flex-1 basis-60"><span className="font-semibold">{euros(l.montant_cents)}</span>, {dateLongue(l.date_operation)} <span className="text-zinc">{l.libelle}</span></p>
                {l.statut === "rapproche" && l.bail_id
                  ? <Link href={`/locations/${l.bail_id}`} className="font-semibold text-email underline-offset-4 hover:underline">{noms.get(l.bail_id) ?? "Voir la location"}</Link>
                  : <Etat ton="neutre">Ignorée</Etat>}
                {gerer && l.statut === "ignore" && <form action={reprendreLigne}><input type="hidden" name="ligne" value={l.id} /><button className="min-h-11 rounded-full px-3 font-semibold text-email hover:bg-email-pale">Reprendre<span className="sr-only"> cette entrée de {euros(l.montant_cents)}</span></button></form>}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-zinc">Un paiement rapproché par erreur s'annule depuis la fiche de la location : l'entrée revient alors dans « À rapprocher ».</p>
        </Partie>
      )}
      {!synchro && <Carte><p className="text-[15px] text-zinc">Le dépôt d'un relevé suffit pour rapprocher vos loyers, et ne coûte rien.</p></Carte>}
    </div>
  );
}
