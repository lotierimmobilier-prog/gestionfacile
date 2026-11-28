import { Formulaire } from "@/components/formulaires";
import { Champ, Etat, Message, classeSaisie } from "@/components/ui";
import { cloturerDepart, enregistrerAdresseDepart, enregistrerRetenues, ouvrirDepart } from "@/lib/actions-locations";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import { lignesDecompte, type Decompte, type Depart } from "@/lib/depart";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Bail } from "@/lib/types";

/** Départ du locataire : ouverture, retenues, décompte, clôture avec restitution du dépôt de garantie. */
export async function BlocDepart({ bail, gerer }: { bail: Bail; gerer: boolean }) {
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("departs").select("*").eq("bail_id", bail.id).maybeSingle();
  const depart = data as Depart | null;

  if (!depart) {
    if (!gerer) return <p className="text-zinc">Aucun départ n'est ouvert pour cette location.</p>;
    return (
      <Formulaire action={ouvrirDepart} envoyer="Ouvrir le départ" className="max-w-2xl">
        <input type="hidden" name="bail" value={bail.id} />
        <p className="text-[15px] text-zinc">Les loyers s'arrêtent à la date de remise des clés (le dernier est calculé au prorata), puis vous établissez le décompte du dépôt de garantie.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ libelle="Remise des clés le"><input name="date_sortie" type="date" required min={bail.date_debut} defaultValue={bail.date_fin ?? ""} className={classeSaisie} /></Champ>
          <Champ libelle="État des lieux de sortie" aide="S'il est conforme à l'état des lieux d'entrée, le dépôt de garantie se rend dans un délai d'un mois. Sinon, le délai est de deux mois.">
            <select name="edl_conforme" required defaultValue="" className={classeSaisie}>
              <option value="" disabled>Choisir…</option>
              <option value="oui">Conforme à l'état des lieux d'entrée</option>
              <option value="non">Des différences sont constatées</option>
            </select>
          </Champ>
        </div>
      </Formulaire>
    );
  }

  const { data: k } = await supabase.rpc("simuler_decompte", { p_depart: depart.id });
  const decompte = k as Decompte;
  const lignes = lignesDecompte(decompte);
  const enRetard = depart.statut === "ouvert" && depart.date_limite < aujourdhuiParis();
  const lignesSaisie = [...depart.retenues, ...Array.from({ length: Math.max(0, 4 - depart.retenues.length) }, () => null)].slice(0, 4);

  return (
    <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
      <div className="space-y-4">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>Clés rendues le <strong>{dateLongue(depart.date_sortie)}</strong>.</span>
          {depart.statut === "cloture" ? <Etat ton="ok">Clôturé</Etat> : enRetard ? <Etat ton="bloquant">Restitution en retard</Etat> : <Etat ton="alerte">En cours</Etat>}
        </p>
        <p className="text-[15px] text-zinc">
          État des lieux {depart.edl_conforme ? "conforme" : "avec différences"} : dépôt de garantie à rendre au plus tard le {dateLongue(depart.date_limite)}.
          {depart.restitue_le && ` Rendu le ${dateLongue(depart.restitue_le)}.`}
        </p>
        <dl className="chiffres grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5">
          {lignes.map(([libelle, montant], i) => (
            <div key={`${libelle}-${i}`} className={`col-span-2 grid grid-cols-subgrid ${i === lignes.length - 1 ? "border-t border-filet pt-2 font-semibold" : ""}`}>
              <dt className={i === lignes.length - 1 ? "" : "text-zinc"}>{libelle}</dt><dd className="text-right">{montant}</dd>
            </div>
          ))}
        </dl>
        {decompte.majoration_cents > 0 && depart.statut === "ouvert" && (
          <Message ton="alerte">Le délai de restitution est dépassé : la loi ajoute 10 % du loyer mensuel hors charges par mois de retard commencé.</Message>
        )}
        <a href={`/locations/${bail.id}/decompte`} target="_blank" rel="noopener"
          className="inline-flex rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">Décompte de sortie<span className="sr-only"> (PDF)</span></a>
        {gerer && (
          <Formulaire action={enregistrerAdresseDepart} envoyer="Enregistrer l'adresse" className="border-t border-filet pt-5">
            <input type="hidden" name="depart" value={depart.id} />
            <Champ libelle="Nouvelle adresse du locataire" aide="Le décompte de sortie est adressé ici. Sans elle, il porte l'adresse du logement quitté.">
              <input name="adresse" maxLength={200} defaultValue={depart.nouvelle_adresse ?? ""} placeholder="5 rue Neuve" className={classeSaisie} />
            </Champ>
            <div className="grid grid-cols-[8rem_1fr] gap-3">
              <Champ libelle="Code postal"><input name="code_postal" inputMode="numeric" pattern="[0-9]{5}" defaultValue={depart.nouveau_code_postal ?? ""} className={classeSaisie} /></Champ>
              <Champ libelle="Ville du locataire"><input name="ville" maxLength={100} defaultValue={depart.nouvelle_ville ?? ""} className={classeSaisie} /></Champ>
            </div>
          </Formulaire>
        )}
      </div>

      {gerer && depart.statut === "ouvert" && (
        <div className="space-y-6">
          <Formulaire action={enregistrerRetenues} envoyer="Enregistrer les retenues">
            <input type="hidden" name="depart" value={depart.id} />
            <p className="text-[15px] font-semibold">Retenues pour dégradations</p>
            <p className="text-sm text-zinc">Chaque retenue doit pouvoir être justifiée (état des lieux, devis, facture). Les loyers impayés sont déjà déduits.</p>
            {lignesSaisie.map((r, i) => (
              <div key={i} className="grid grid-cols-[1fr_7rem] gap-2">
                <input name={`libelle_${i}`} aria-label={`Libellé de la retenue ${i + 1}`} defaultValue={r?.libelle ?? ""} placeholder="Remplacement d'une vitre" className={classeSaisie} />
                <input name={`montant_${i}`} aria-label={`Montant de la retenue ${i + 1} (€)`} inputMode="decimal" defaultValue={r ? (r.montant_cents / 100).toFixed(2).replace(".", ",") : ""} placeholder="120" className={classeSaisie} />
              </div>
            ))}
          </Formulaire>
          <Formulaire action={cloturerDepart} envoyer={decompte.restitution_cents > 0 ? "Clôturer et restituer" : "Clôturer le départ"} className="border-t border-filet pt-5">
            <input type="hidden" name="depart" value={depart.id} /><input type="hidden" name="bail" value={bail.id} />
            <Champ libelle="Dépôt restitué le" aide="La clôture fige le décompte et passe les écritures. Elle ne s'annule pas.">
              <input name="date" type="date" required max={aujourdhuiParis()} defaultValue={aujourdhuiParis()} className={`${classeSaisie} max-w-56`} />
            </Champ>
          </Formulaire>
        </div>
      )}
    </div>
  );
}
