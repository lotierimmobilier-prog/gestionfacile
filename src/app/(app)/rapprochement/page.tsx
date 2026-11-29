import Link from "next/link";
import { Formulaire } from "@/components/formulaires";
import { Bouton, Carte, Etat, Message, Partie, classeSaisie } from "@/components/ui";
import { ignorerLigne, importerReleve, rapprocherLesSurs, rapprocherLigne, reprendreLigne } from "@/lib/actions-rapprochement";
import { euros } from "@/lib/argent";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { lireCandidats, type LigneEnBase } from "@/lib/rapprochement";
import { paiementSemblable, proposer, type PaiementSaisi } from "@/lib/releve";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Rapprochement bancaire" };

const LIMITE = 200;

export default async function Rapprochement({ searchParams }: { searchParams: Promise<{ ok?: string; faits?: string; echecs?: string }> }) {
  const q = await searchParams;
  const c = await contexte();
  const supabase = await supabaseServeur();
  const aujourdhui = aujourdhuiParis();
  const depuis = new Date(Date.UTC(+aujourdhui.slice(0, 4), +aujourdhui.slice(5, 7) - 1, +aujourdhui.slice(8, 10) - 150)).toISOString().slice(0, 10);
  const [candidats, { data: a }, { data: t }, { data: r }, { data: pq }, { data: lies }] = await Promise.all([
    lireCandidats(c.organisation.id),
    supabase.from("releves_lignes").select("*").eq("organisation_id", c.organisation.id).eq("statut", "a_traiter").order("date_operation", { ascending: false }).limit(LIMITE),
    supabase.from("releves_lignes").select("*").eq("organisation_id", c.organisation.id).neq("statut", "a_traiter").order("traite_le", { ascending: false }).limit(30),
    supabase.from("releves_bancaires").select("id, nom_fichier, nb_importees, nb_doublons, created_at").eq("organisation_id", c.organisation.id).order("created_at", { ascending: false }).limit(5),
    supabase.from("paiements").select("id, bail_id, montant_cents, date_paiement").eq("organisation_id", c.organisation.id).eq("objet", "loyer").is("annule_le", null).gte("date_paiement", depuis).limit(2000),
    supabase.from("releves_lignes").select("paiement_id").eq("organisation_id", c.organisation.id).not("paiement_id", "is", null).limit(5000),
  ]);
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
        <h1 className="text-[44px]">Rapprochement bancaire</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Déposez le relevé de votre compte : chaque virement reçu est rapproché du bon locataire, et le paiement s'enregistre.</p>
      </header>

      {q.ok === "ligne" && <Message ton="ok">Paiement enregistré.</Message>}
      {q.ok === "lot" && (Number(q.faits) > 0
        ? <Message ton="ok">{Number(q.faits)} paiement{Number(q.faits) > 1 ? "s" : ""} enregistré{Number(q.faits) > 1 ? "s" : ""}.{Number(q.echecs) > 0 && ` ${Number(q.echecs)} n'ont pas pu l'être.`}</Message>
        : <Message ton="alerte">Aucune entrée ne correspond avec certitude. Rapprochez-les une par une ci-dessous.</Message>)}

      {gerer && (
        <Partie titre="Déposer un relevé">
          <Formulaire action={importerReleve} envoyer="Importer le relevé" className="max-w-2xl">
            <p className="text-[15px] text-zinc">
              Sur le site de votre banque, téléchargez les opérations de votre compte au format <strong>CSV</strong>, <strong>OFX</strong>, <strong>QIF</strong> ou <strong>CAMT.053</strong>, puis déposez le fichier ici.
              Seules les entrées d'argent sont retenues. Le fichier n'est pas conservé, et un relevé déposé deux fois ne crée aucun doublon.
            </p>
            <label className="block text-[15px] font-semibold">Fichier du relevé
              <input name="fichier" type="file" required accept=".csv,.ofx,.qfx,.qif,.xml,.txt,text/csv,application/xml,text/xml" className={`${classeSaisie} mt-1 block cursor-pointer py-2.5`} />
            </label>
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
                  <li key={l.id} className="grid gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0 lg:grid-cols-[1fr_auto] lg:items-start">
                    <div className="min-w-0">
                      <p className="chiffres text-lg font-semibold">{euros(l.montant_cents)} <span className="text-[15px] font-normal text-zinc">le {dateLongue(l.date_operation)}</span></p>
                      <p className="break-words text-[15px] text-zinc">{l.libelle || "Sans libellé"}</p>
                      {dbl && <p className="mt-1"><Etat ton="alerte">Peut-être déjà saisi à la main</Etat> <span className="text-sm text-zinc">Un paiement de {euros(dbl.montantCents)} est enregistré le {dateLongue(dbl.date)} pour {noms.get(dbl.bailId) ?? "une location"}.</span></p>}
                      {p && !dbl && <p className="mt-1"><Etat ton={p.sur === "nom et montant" ? "ok" : "alerte"}>{p.sur === "nom et montant" ? "Correspondance sûre" : p.sur === "nom" ? "Le nom correspond, pas le montant" : "Le montant correspond, pas le nom"}</Etat></p>}
                    </div>
                    {gerer && (
                      <div className="flex flex-wrap items-start gap-3">
                        <Formulaire key={`${l.id}-${p?.bailId ?? ""}`} action={rapprocherLigne} envoyer="Rapprocher" className="flex flex-wrap items-end gap-3 space-y-0!">
                          <input type="hidden" name="ligne" value={l.id} />
                          <select name="bail" aria-label={`Location pour ${euros(l.montant_cents)} du ${dateLongue(l.date_operation)}`} defaultValue={p?.bailId ?? ""} className={`${classeSaisie} w-full max-w-72`}>
                            <option value="">Choisir la location…</option>
                            {candidats.map((x) => <option key={x.bailId} value={x.bailId}>{x.locataires}, {x.designation}</option>)}
                          </select>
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
      <Carte><p className="text-[15px] text-zinc">La synchronisation automatique avec votre banque n'est pas proposée : elle exige un prestataire agréé et un abonnement. Le dépôt d'un relevé suffit, et ne coûte rien.</p></Carte>
    </div>
  );
}
