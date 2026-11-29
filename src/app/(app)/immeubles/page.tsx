import Link from "next/link";
import { ChampsAdresse } from "@/components/champs-adresse";
import { Formulaire } from "@/components/formulaires";
import { Champ, Etat, Partie, classeSaisie } from "@/components/ui";
import { ajouterImmeuble, modifierImmeuble, rattacherLogement, supprimerImmeuble } from "@/lib/actions-immeubles";
import { euros } from "@/lib/argent";
import { peutGerer } from "@/lib/droits";
import { syntheseImmeuble, type BailActif, type Immeuble, type LotImmeuble } from "@/lib/immeubles";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Immeubles" };

export default async function Immeubles() {
  const c = await contexte();
  const gerer = peutGerer(c.role);
  const supabase = await supabaseServeur();
  const [{ data: i }, { data: l }, { data: b }] = await Promise.all([
    supabase.from("immeubles").select("id, nom, adresse, code_postal, ville, notes").eq("organisation_id", c.organisation.id).order("nom"),
    supabase.from("lots").select("id, designation, immeuble_id, est_demo").eq("organisation_id", c.organisation.id).order("designation"),
    supabase.from("baux").select("lot_id, loyer_cents, charges_cents").eq("organisation_id", c.organisation.id).eq("statut", "actif").eq("est_demo", false),
  ]);
  const immeubles = (i ?? []) as Immeuble[];
  const lots = ((l ?? []) as (LotImmeuble & { est_demo: boolean })[]).filter((x) => !x.est_demo);
  const baux = (b ?? []) as BailActif[];
  const isoles = lots.filter((x) => !x.immeuble_id);

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Immeubles</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Regroupez les logements d'un même immeuble : vous voyez d'un coup d'œil combien sont loués, combien sont vacants, et ce que l'immeuble rapporte par mois.</p>
      </header>

      {gerer && (
        <Partie titre="Ajouter un immeuble" id="ajouter">
          <Formulaire action={ajouterImmeuble} envoyer="Ajouter l'immeuble" className="max-w-2xl">
            <Champ libelle="Nom de l'immeuble" aide="Le nom par lequel vous le reconnaissez : « Résidence des Tilleuls », « 12 rue des Lilas »…"><input name="nom" required maxLength={120} className={classeSaisie} /></Champ>
            <ChampsAdresse />
          </Formulaire>
        </Partie>
      )}

      {immeubles.length === 0 ? <p className="px-1 text-zinc">Aucun immeuble pour l'instant. Vos logements restent utilisables sans immeuble : ce regroupement est facultatif.</p> : immeubles.map((m) => {
        const s = syntheseImmeuble(lots, baux, m.id);
        const siens = lots.filter((x) => x.immeuble_id === m.id);
        return (
          <Partie key={m.id} titre={m.nom} id={`imm-${m.id}`}>
            <p className="text-[15px] text-zinc">{[m.adresse, [m.code_postal, m.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "Adresse non renseignée"}</p>
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
              {[["Logements", String(s.logements)], ["Loués", `${s.loues}${s.occupationPct !== null ? ` (${s.occupationPct} %)` : ""}`], ["Vacants", String(s.vacants)], ["Loyers par mois", euros(s.loyersCents)]].map(([t, v]) => (
                <div key={t}><dt className="text-sm text-zinc">{t}</dt><dd className="chiffres text-xl font-semibold">{v}</dd></div>
              ))}
            </dl>
            {m.notes && <p className="mt-3 whitespace-pre-line text-[15px] text-zinc">{m.notes}</p>}
            {siens.length > 0 ? (
              <ul className="mt-5 divide-y divide-filet border-t border-filet text-[15px]">
                {siens.map((x) => {
                  const loue = baux.some((y) => y.lot_id === x.id);
                  return (
                    <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
                      <Link href={`/biens/${x.id}`} className="font-semibold underline-offset-4 hover:text-email hover:underline">{x.designation}</Link>
                      <span className="flex items-center gap-3"><Etat ton={loue ? "ok" : "alerte"}>{loue ? "Loué" : "Vacant"}</Etat>
                        {gerer && <form action={rattacherLogement}><input type="hidden" name="lot" value={x.id} /><input type="hidden" name="immeuble" value="" />
                          <button className="min-h-10 rounded-full px-3 font-semibold text-tampon hover:bg-tampon-pale">Détacher<span className="sr-only"> {x.designation}</span></button></form>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="mt-4 text-[15px] text-zinc">Aucun logement rattaché pour l'instant.</p>}
            {gerer && isoles.length > 0 && (
              <form action={rattacherLogement} className="mt-4 flex flex-wrap items-end gap-3">
                <input type="hidden" name="immeuble" value={m.id} />
                <label className="text-sm font-semibold">Rattacher un logement
                  <select name="lot" defaultValue="" required className={`mt-1 block ${classeSaisie}`}><option value="" disabled>Choisir…</option>{isoles.map((x) => <option key={x.id} value={x.id}>{x.designation}</option>)}</select>
                </label>
                <button className="min-h-12 rounded-full bg-email-pale px-5 font-semibold text-email hover:bg-email hover:text-white">Rattacher</button>
              </form>
            )}
            {gerer && (
              <details className="mt-4">
                <summary className="min-h-11 cursor-pointer py-2 text-[15px] font-semibold text-email">Modifier ou supprimer l'immeuble</summary>
                <Formulaire action={modifierImmeuble} envoyer="Enregistrer" className="mt-2 max-w-2xl">
                  <input type="hidden" name="id" value={m.id} />
                  <Champ libelle="Nom"><input name="nom" required maxLength={120} defaultValue={m.nom} className={classeSaisie} /></Champ>
                  <ChampsAdresse defaut={m} />
                  <Champ libelle="Notes"><textarea name="notes" rows={2} maxLength={1000} defaultValue={m.notes ?? ""} className={`${classeSaisie} py-3`} /></Champ>
                </Formulaire>
                <form action={supprimerImmeuble} className="mt-2"><input type="hidden" name="id" value={m.id} />
                  <button className="min-h-11 rounded-full px-4 text-[15px] font-semibold text-tampon hover:bg-tampon-pale">Supprimer l'immeuble<span className="sr-only"> {m.nom}</span></button>
                  <span className="ml-2 text-sm text-zinc">Ses logements sont conservés.</span></form>
              </details>
            )}
          </Partie>
        );
      })}

      {isoles.length > 0 && immeubles.length > 0 && <p className="px-1 text-[15px] text-zinc">{isoles.length} logement{isoles.length > 1 ? "s ne sont" : " n'est"} rattaché{isoles.length > 1 ? "s" : ""} à aucun immeuble.</p>}
    </div>
  );
}
