import { Formulaire } from "@/components/formulaires";
import { Champ, Etat, Partie, classeSaisie } from "@/components/ui";
import { ajouterRappel, supprimerRappel, terminerRappel } from "@/lib/actions-rappels";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { REPETITIONS, classerRappels, delaiLisible, joursAvant, libelleRepetition, type Rappel } from "@/lib/rappels";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Tâches et échéances" };

export default async function Taches() {
  const c = await contexte();
  const gerer = peutGerer(c.role);
  const aujourdhui = aujourdhuiParis();
  const supabase = await supabaseServeur();
  const [{ data: r }, { data: l }] = await Promise.all([
    supabase.from("rappels").select("id, lot_id, titre, notes, echeance, repetition, fait_le").eq("organisation_id", c.organisation.id).order("echeance").limit(300),
    supabase.from("lots").select("id, designation, est_demo").eq("organisation_id", c.organisation.id).order("created_at"),
  ]);
  const lots = ((l ?? []) as { id: string; designation: string; est_demo: boolean }[]).filter((x) => !x.est_demo);
  const nomLot = (id: string | null) => lots.find((x) => x.id === id)?.designation;
  const { enRetard, bientot, plusTard, faits } = classerRappels((r ?? []) as Rappel[], aujourdhui);
  const groupes = [
    { titre: "En retard", liste: enRetard, ton: "bloquant" as const }, { titre: "Dans les sept jours", liste: bientot, ton: "alerte" as const },
    { titre: "Plus tard", liste: plusTard, ton: "neutre" as const },
  ].filter((g) => g.liste.length > 0);

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-4xl sm:text-[44px]">Tâches et échéances</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Ce que vous ne voulez pas oublier : renouveler une assurance, relever un compteur, rappeler un artisan. Les tâches en retard ou proches apparaissent sur votre tableau de bord.</p>
      </header>

      {gerer && (
        <Partie titre="Nouvelle tâche" id="ajouter">
          <Formulaire action={ajouterRappel} envoyer="Ajouter la tâche" className="max-w-2xl">
            <Champ libelle="Que faut-il faire ?"><input name="titre" required maxLength={160} placeholder="Renouveler l'assurance propriétaire non occupant" className={classeSaisie} /></Champ>
            <div className="grid gap-4 sm:grid-cols-3">
              <Champ libelle="Pour le"><input name="echeance" type="date" required defaultValue={aujourdhui} className={classeSaisie} /></Champ>
              <Champ libelle="Répétition"><select name="repetition" defaultValue="aucune" className={classeSaisie}>{REPETITIONS.map((x) => <option key={x.code} value={x.code}>{x.libelle}</option>)}</select></Champ>
              <Champ libelle="Logement (facultatif)">
                <select name="lot" defaultValue="" className={classeSaisie}><option value="">Aucun en particulier</option>{lots.map((x) => <option key={x.id} value={x.id}>{x.designation}</option>)}</select>
              </Champ>
            </div>
            <Champ libelle="Notes"><textarea name="notes" rows={2} maxLength={1000} className={`${classeSaisie} py-3`} /></Champ>
          </Formulaire>
        </Partie>
      )}

      {groupes.length === 0 ? <p className="px-1 text-zinc">Aucune tâche en attente. Vous êtes à jour.</p> : groupes.map((g) => (
        <Partie key={g.titre} titre={`${g.titre} (${g.liste.length})`}>
          <ul className="divide-y divide-filet">
            {g.liste.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3.5 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="break-words font-semibold">{x.titre}</p>
                  <p className="text-sm text-zinc">
                    {dateLongue(x.echeance)}, {delaiLisible(joursAvant(x.echeance, aujourdhui))}
                    {nomLot(x.lot_id) ? `, ${nomLot(x.lot_id)}` : ""}{x.repetition !== "aucune" ? `, ${libelleRepetition(x.repetition).toLowerCase()}` : ""}
                  </p>
                  {x.notes && <p className="mt-1 whitespace-pre-line text-sm text-zinc">{x.notes}</p>}
                </div>
                {g.ton !== "neutre" && <Etat ton={g.ton}>{g.titre === "En retard" ? "En retard" : "À faire"}</Etat>}
                {gerer && (
                  <div className="flex gap-2">
                    <form action={terminerRappel}><input type="hidden" name="id" value={x.id} />
                      <button className="min-h-11 rounded-full bg-email-pale px-4 text-[15px] font-semibold text-email hover:bg-email hover:text-white">C'est fait<span className="sr-only"> : {x.titre}</span></button></form>
                    <form action={supprimerRappel}><input type="hidden" name="id" value={x.id} />
                      <button className="min-h-11 rounded-full px-3 text-[15px] font-semibold text-tampon hover:bg-tampon-pale">Supprimer<span className="sr-only"> : {x.titre}</span></button></form>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Partie>
      ))}

      {faits.length > 0 && (
        <Partie titre="Faites récemment">
          <ul className="divide-y divide-filet text-[15px]">
            {faits.slice(0, 10).map((x) => (
              <li key={x.id} className="flex flex-wrap justify-between gap-x-4 py-2.5 first:pt-0 last:pb-0"><span className="text-zinc line-through">{x.titre}</span><span className="text-zinc">fait le {dateLongue(x.fait_le!)}</span></li>
            ))}
          </ul>
        </Partie>
      )}
    </div>
  );
}
