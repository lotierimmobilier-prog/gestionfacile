import { Formulaire } from "@/components/formulaires";
import { Registre, STATUTS } from "@/components/logements";
import { Bouton, Champ, LienBouton, Partie, Plaque, classeSaisie } from "@/components/ui";
import { ajouterLot, changerStatut, supprimerExemple } from "@/lib/actions-biens";
import { peutGerer } from "@/lib/droits";
import { etatQuota } from "@/lib/offres";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Lot } from "@/lib/types";

export const metadata = { title: "Biens" };

export default async function Biens() {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("lots").select("*").eq("organisation_id", c.organisation.id).order("created_at");
  const lots = (data ?? []) as Lot[];
  const gerer = peutGerer(c.role);
  const quota = etatQuota(c.quota);
  const exemple = lots.some((l) => l.est_demo);
  const s = c.quota.utilises > 1 ? "s" : "";

  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-4 px-1">
        <div>
          <h1 className="text-[44px]">Biens</h1>
          <p className="mt-2 text-lg text-zinc">
            {quota.illimite ? `${c.quota.utilises} logement${s} en gestion.`
              : `${c.quota.utilises} logement${s} sur les ${c.quota.maximum} de votre offre ${c.plan.nom}.`}
          </p>
        </div>
        {exemple && gerer && <form action={supprimerExemple}><Bouton ton="contour">Supprimer l'exemple</Bouton></form>}
      </header>

      <Partie titre="Vos logements">
        {lots.length === 0 ? (
          <div className="flex items-center gap-5">
            <Plaque libre />
            <p className="max-w-lg">
              <strong className="block">Aucun logement pour l'instant</strong>
              <span className="text-zinc">Chaque appartement, maison, garage ou local que vous louez aura sa ligne ici, avec sa plaque et son statut.</span>
            </p>
          </div>
        ) : (
          <Registre lots={lots} action={!gerer ? undefined : (lot) => !lot.est_demo && (
            <form action={changerStatut} className="flex basis-full items-center gap-2 sm:basis-auto">
              <input type="hidden" name="id" value={lot.id} />
              <label className="sr-only" htmlFor={`statut-${lot.id}`}>Statut</label>
              <select id={`statut-${lot.id}`} name="statut" defaultValue={lot.statut} className="min-h-10 rounded-full border border-filet bg-page px-3 text-sm">
                {Object.entries(STATUTS).map(([v, st]) => <option key={v} value={v}>{st.libelle}</option>)}
              </select>
              <button className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">Enregistrer</button>
            </form>
          )} />
        )}
      </Partie>

      {gerer && (
        <Partie titre="Ajouter un logement" id="ajouter">
          {quota.atteint ? (
            <div className="max-w-xl">
              <p>
                Votre offre {c.plan.nom} comprend {c.quota.maximum} logements et vous les utilisez tous.
                Un logement vendu ou sorti de gestion libère une place.
              </p>
              <LienBouton href="/abonnement?motif=limite" className="mt-4">Voir les offres</LienBouton>
            </div>
          ) : (
            <Formulaire action={ajouterLot} envoyer="Ajouter ce logement" className="max-w-xl">
              <Champ libelle="Désignation" aide="Le nom que vous donnez à ce logement pour le reconnaître : « T2 rue des Lilas », « Garage n° 4 »… Il figurera sur vos documents.">
                <input name="designation" required maxLength={120} placeholder="T2 rue des Lilas" className={classeSaisie} />
              </Champ>
              <Champ libelle="Adresse" aide="Numéro et rue. Le numéro s'inscrit sur la plaque du logement. Vous compléterez le reste de la fiche plus tard.">
                <input name="adresse" autoComplete="off" className={classeSaisie} />
              </Champ>
              <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
                <Champ libelle="Code postal"><input name="code_postal" inputMode="numeric" maxLength={5} className={classeSaisie} /></Champ>
                <Champ libelle="Ville"><input name="ville" className={classeSaisie} /></Champ>
              </div>
            </Formulaire>
          )}
        </Partie>
      )}
    </div>
  );
}
