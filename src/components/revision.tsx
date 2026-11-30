import { Fragment } from "react";
import { Formulaire } from "@/components/formulaires";
import { Bouton, Champ, Etat, Message, classeSaisie } from "@/components/ui";
import { annulerRegularisation, annulerRevision, appliquerRegularisation, appliquerRevision } from "@/lib/actions-locations";
import { euros } from "@/lib/argent";
import { dateLongue } from "@/lib/dates";
import { lignesRegularisation, moisLisible, phraseProrata, prorataApplique, type DetailRegularisation } from "@/lib/regularisation";
import { trimestreLisible, type Revision, type Simulation } from "@/lib/revision";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Bail } from "@/lib/types";

const indice = (v?: number) => Number(v ?? 0).toFixed(2).replace(".", ",");

/** Le calcul d'une révision, en clair. */
export function CalculRevision({ s }: { s: Simulation }) {
  return (
    <dl className="chiffres grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-[15px]">
      <dt className="text-zinc">{s.indice_code ?? "IRL"} du {trimestreLisible(s.trimestre!)} {s.annee_ancienne}</dt><dd className="text-right">{indice(s.indice_ancien)}</dd>
      <dt className="text-zinc">{s.indice_code ?? "IRL"} du {trimestreLisible(s.trimestre!)} {s.annee_nouvelle}</dt><dd className="text-right">{indice(s.indice_nouveau)}</dd>
      <dt className="text-zinc">Loyer actuel hors charges</dt><dd className="text-right">{euros(s.ancien_loyer_cents!)}</dd>
      <dt className="border-t border-filet pt-2 font-semibold">Nouveau loyer hors charges</dt>
      <dd className="border-t border-filet pt-2 text-right font-semibold">{euros(s.nouveau_loyer_cents!)}</dd>
    </dl>
  );
}

/** Révision du loyer d'un bail : simulation, application, historique. */
export async function BlocRevision({ bail, trimestre, gerer }: { bail: Bail; trimestre?: number; gerer: boolean }) {
  const supabase = await supabaseServeur();
  const [{ data: sim }, { data: hist }] = await Promise.all([
    supabase.rpc("simuler_revision", { p_bail: bail.id, p_trimestre: trimestre ?? null }),
    supabase.from("revisions").select("*").eq("bail_id", bail.id).order("created_at", { ascending: false }),
  ]);
  const s = sim as Simulation | null;
  const revisions = (hist ?? []) as Revision[];
  const derniere = revisions.find((r) => !r.annulee_le);

  return (
    <div className="space-y-5">
      {!s ? null : s.code === "trimestre_manquant" ? (
        <form method="get" className="space-y-3">
          <p className="text-[15px] text-zinc">La révision annuelle est possible depuis le {dateLongue(s.date_revision!)}. Indiquez l'indice inscrit dans le bail pour voir le calcul.</p>
          <div className="flex flex-wrap items-end gap-3">
            <Champ libelle={`Trimestre de référence de l'${s.indice_code ?? "IRL"}`} aide="Il figure dans la clause de révision du bail. S'il n'y figure pas, retenez le dernier indice publié à la date de signature.">
              <select name="trimestre" className={classeSaisie} defaultValue="">
                <option value="" disabled>Choisir…</option>
                {[1, 2, 3, 4].map((t) => <option key={t} value={t}>{trimestreLisible(t)}</option>)}
              </select>
            </Champ>
            <Bouton ton="contour">Calculer la révision</Bouton>
          </div>
        </form>
      ) : s.possible ? (
        <div className="space-y-4">
          <p className="text-[15px] text-zinc">Révision possible depuis le {dateLongue(s.date_revision!)}. Elle s'appliquera aux prochains loyers, sans effet sur les précédents.</p>
          <CalculRevision s={s} />
          {gerer && (
            <Formulaire action={appliquerRevision} envoyer="Appliquer la révision">
              <input type="hidden" name="bail" value={bail.id} />
              <input type="hidden" name="trimestre" value={s.trimestre} />
            </Formulaire>
          )}
        </div>
      ) : s.code === "gel_dpe" ? (
        <div className="space-y-3">
          <Message ton="alerte">{s.message}</Message>
          <p className="text-[15px] text-zinc">Le calcul aurait donné {euros(s.nouveau_loyer_cents!)} au lieu de {euros(s.ancien_loyer_cents!)}. Le loyer reste inchangé.</p>
        </div>
      ) : (
        <p className="text-zinc">{s.message}</p>
      )}

      {revisions.length > 0 && (
        <ul className="divide-y divide-filet border-t border-filet">
          {revisions.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-[15px]">
              <p className={`chiffres min-w-0 flex-1 basis-52 ${r.annulee_le ? "text-zinc line-through" : ""}`}>
                Le {dateLongue(r.demandee_le)} : {euros(r.ancien_loyer_cents)} → <span className="font-semibold">{euros(r.nouveau_loyer_cents)}</span>
              </p>
              {r.annulee_le ? <Etat>Annulée</Etat> : (
                <>
                  <a href={`/locations/${bail.id}/revision/${r.id}`} target="_blank" rel="noopener"
                    className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">Lettre au locataire<span className="sr-only"> (PDF)</span></a>
                  {gerer && r.id === derniere?.id && (
                    <form action={annulerRevision}>
                      <input type="hidden" name="revision" value={r.id} />
                      <button className="rounded-full px-3 py-2 text-sm font-semibold text-tampon hover:bg-tampon-pale">Annuler la révision</button>
                    </form>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Regularisation = DetailRegularisation & { id: string; periode_debut: string; periode_fin: string; annulee_le: string | null };

/** Régularisation des charges d'un bail : choix de la période, aperçu, application, historique. */
export async function BlocRegularisation({ bail, debut, fin, gerer }: { bail: Bail; debut?: string; fin?: string; gerer: boolean }) {
  const supabase = await supabaseServeur();
  const { data: hist } = await supabase.from("regularisations").select("*").eq("bail_id", bail.id).order("created_at", { ascending: false });
  const passees = (hist ?? []) as Regularisation[];
  const anneePassee = new Date().getFullYear() - 1;
  const valide = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
  const d = valide(debut), f = valide(fin);
  let apercu: (DetailRegularisation & { depenses: number }) | null = null;
  let refus: string | null = null;
  if (d && f) {
    const { data, error } = await supabase.rpc("simuler_regularisation", { p_bail: bail.id, p_debut: d, p_fin: f });
    if (error) refus = error.code?.startsWith("GF") ? error.message : "La simulation n'a pas pu aboutir."; else apercu = data;
  }

  if (bail.mode_charges === "forfait") return <p className="text-zinc">Ce bail prévoit un forfait de charges : il ne se régularise pas.</p>;
  return (
    <div className="space-y-5">
      <form method="get" className="flex flex-wrap items-end gap-3">
        <Champ libelle="Charges du"><input name="regul_debut" type="date" required defaultValue={d ?? `${anneePassee}-01-01`} className={classeSaisie} /></Champ>
        <Champ libelle="au"><input name="regul_fin" type="date" required defaultValue={f ?? `${anneePassee}-12-31`} className={classeSaisie} /></Champ>
        <Bouton ton="contour">Calculer la régularisation</Bouton>
      </form>
      {refus && <Message ton="bloquant">{refus}</Message>}
      {apercu && (
        <div className="space-y-4">
          <dl className="chiffres grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-[15px]">
            {lignesRegularisation(apercu).map(([libelle, valeur], i, tout) => {
              const dernier = i === tout.length - 1;
              return (
                <Fragment key={libelle}>
                  <dt className={dernier ? "border-t border-filet pt-2 font-semibold" : "text-zinc"}>{libelle}{i === 0 && !phraseProrata(apercu) ? ` (${apercu.depenses} dépense${apercu.depenses > 1 ? "s" : ""})` : ""}</dt>
                  <dd className={dernier ? "border-t border-filet pt-2 text-right font-semibold" : "text-right"}>{valeur}</dd>
                </Fragment>
              );
            })}
          </dl>
          {phraseProrata(apercu) && <Message ton="alerte">{phraseProrata(apercu)} {apercu.depenses} dépense{apercu.depenses > 1 ? "s" : ""} récupérable{apercu.depenses > 1 ? "s" : ""} sur la période.</Message>}
          {apercu.depenses === 0 && <Message ton="alerte">Aucune charge récupérable n'est enregistrée pour ce logement sur la période. Vérifiez vos dépenses avant de régulariser.</Message>}
          {gerer && (
            <Formulaire action={appliquerRegularisation} envoyer="Enregistrer la régularisation">
              <input type="hidden" name="bail" value={bail.id} /><input type="hidden" name="debut" value={d} /><input type="hidden" name="fin" value={f} />
            </Formulaire>
          )}
        </div>
      )}
      {passees.length > 0 && (
        <ul className="divide-y divide-filet border-t border-filet">
          {passees.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-[15px]">
              <p className={`chiffres min-w-0 flex-1 basis-52 ${r.annulee_le ? "text-zinc line-through" : ""}`}>
                Du {dateLongue(r.periode_debut)} au {dateLongue(r.periode_fin)} :{" "}
                <span className="font-semibold">{r.solde_cents > 0 ? `${euros(r.solde_cents)} de complément` : r.solde_cents < 0 ? `${euros(-r.solde_cents)} rendus` : "à l'équilibre"}</span>
                {prorataApplique(r) && <span className="block text-sm font-normal text-zinc">Charges au prorata de l'occupation : {moisLisible(r.mois_occupes!)} mois sur {moisLisible(r.mois_periode!)}.</span>}
              </p>
              {!r.annulee_le && (
                <a href={`/locations/${bail.id}/regularisation/${r.id}`} target="_blank" rel="noopener"
                  className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">
                  Décompte<span className="sr-only"> de la régularisation du {dateLongue(r.periode_debut)} au {dateLongue(r.periode_fin)} (PDF)</span>
                </a>
              )}
              {r.annulee_le ? <Etat>Annulée</Etat> : gerer && (
                <form action={annulerRegularisation}>
                  <input type="hidden" name="regularisation" value={r.id} />
                  <button className="rounded-full px-3 py-2 text-sm font-semibold text-tampon hover:bg-tampon-pale">Annuler la régularisation</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
