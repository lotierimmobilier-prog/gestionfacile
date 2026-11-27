import { Formulaire } from "@/components/formulaires";
import { Bouton, Carte, Champ, EtatVide, LienBouton, Pastille, classeSaisie } from "@/components/ui";
import { ajouterLot, changerStatut, supprimerExemple } from "@/lib/actions-biens";
import { peutGerer } from "@/lib/droits";
import { etatQuota } from "@/lib/offres";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Lot, StatutLot } from "@/lib/types";

export const metadata = { title: "Biens" };

const STATUTS: Record<StatutLot, { libelle: string; ton: "ok" | "alerte" | "neutre" }> = {
  loue: { libelle: "Loué", ton: "ok" },
  vacant: { libelle: "Vacant", ton: "alerte" },
  vendu: { libelle: "Vendu", ton: "neutre" },
  perdu: { libelle: "Sorti de gestion", ton: "neutre" },
};

export default async function Biens() {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("lots").select("*").eq("organisation_id", c.organisation.id).order("created_at");
  const lots = (data ?? []) as Lot[];
  const gerer = peutGerer(c.role);
  const quota = etatQuota(c.quota);
  const exemple = lots.some((l) => l.est_demo);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Biens</h1>
          <p className="mt-1 text-discret">
            {quota.illimite ? `${c.quota.utilises} logement${c.quota.utilises > 1 ? "s" : ""} en gestion.`
              : `${c.quota.utilises} logement${c.quota.utilises > 1 ? "s" : ""} sur les ${c.quota.maximum} de votre offre ${c.plan.nom}.`}
          </p>
        </div>
        {exemple && gerer && (
          <form action={supprimerExemple}><Bouton ton="contour">Supprimer l'exemple</Bouton></form>
        )}
      </header>

      {lots.length === 0 ? (
        <EtatVide titre="Aucun logement pour l'instant"
          texte="Vos appartements, maisons, garages et locaux apparaîtront ici, avec leur statut et leur locataire." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {lots.map((lot) => (
            <li key={lot.id} className="rounded-2xl border border-trait bg-surface p-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-semibold leading-snug">{lot.designation}</h2>
                <Pastille ton={STATUTS[lot.statut].ton}>{STATUTS[lot.statut].libelle}</Pastille>
              </div>
              <p className="mt-1 text-sm text-discret">
                {[lot.adresse, [lot.code_postal, lot.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "Adresse à compléter"}
              </p>
              {lot.est_demo ? (
                <p className="mt-3"><Pastille ton="marque">Exemple</Pastille></p>
              ) : gerer && (
                <form action={changerStatut} className="mt-4 flex items-center gap-2">
                  <input type="hidden" name="id" value={lot.id} />
                  <label className="text-sm text-discret" htmlFor={`statut-${lot.id}`}>Statut</label>
                  <select id={`statut-${lot.id}`} name="statut" defaultValue={lot.statut} className="min-h-9 rounded-lg border border-trait bg-surface px-2 text-sm">
                    {Object.entries(STATUTS).map(([v, s]) => <option key={v} value={v}>{s.libelle}</option>)}
                  </select>
                  <button className="rounded-lg px-2 py-1.5 text-sm font-medium text-marque hover:bg-marque-pale">Enregistrer</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}

      {gerer && (
        <Carte id="ajouter" className="scroll-mt-6">
          <h2 className="text-lg font-semibold">Ajouter un logement</h2>
          {quota.atteint ? (
            <div className="mt-2">
              <p className="text-sm text-discret">
                Votre offre {c.plan.nom} comprend {c.quota.maximum} logements et vous les utilisez tous. Un logement vendu ou sorti de gestion libère une place.
              </p>
              <LienBouton href="/abonnement?motif=limite" className="mt-4">Voir les offres</LienBouton>
            </div>
          ) : (
            <Formulaire action={ajouterLot} envoyer="Ajouter ce logement" className="mt-4">
              <Champ libelle="Désignation" aide="Le nom que vous donnez à ce logement pour le reconnaître : « T2 rue des Lilas », « Garage n° 4 »… Il figurera sur vos documents.">
                <input name="designation" required maxLength={120} placeholder="T2 rue des Lilas" className={classeSaisie} />
              </Champ>
              <Champ libelle="Adresse" aide="Numéro et rue. Vous pourrez compléter le reste de la fiche plus tard.">
                <input name="adresse" autoComplete="off" className={classeSaisie} />
              </Champ>
              <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
                <Champ libelle="Code postal"><input name="code_postal" inputMode="numeric" maxLength={5} className={classeSaisie} /></Champ>
                <Champ libelle="Ville"><input name="ville" className={classeSaisie} /></Champ>
              </div>
            </Formulaire>
          )}
        </Carte>
      )}
    </div>
  );
}
