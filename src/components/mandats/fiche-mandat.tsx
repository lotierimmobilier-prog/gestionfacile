import { Formulaire } from "@/components/formulaires";
import { Carte, Champ, Etat, classeSaisie } from "@/components/ui";
import { enregistrerIbanProprietaire } from "@/lib/actions-banque";
import { modifierOptionsMandat, rattacherLot } from "@/lib/actions-pro";
import { creerAccesProprietaire, revoquerAccesProprietaire } from "@/lib/actions-proprietaire";
import { exempleBase, libelleBase, libelleDetenteur, taux, type BaseHonoraires, type DetenteurDepot } from "@/lib/crg";
import { ChoixOptionsMandat } from "./options-mandat";
import { dateLongue } from "@/lib/dates";

export type Mandat = { id: string; numero: number; date_debut: string; taux_honoraires: number; base_honoraires: BaseHonoraires; depot_garantie_detenteur: DetenteurDepot | null; proprietaires: { id: string; civilite: string | null; prenom: string; nom: string; email: string | null; iban_fin: string | null } };
export type LotCourt = { id: string; designation: string; mandat_id: string | null; est_demo: boolean };
export const nomProprietaire = (p: Mandat["proprietaires"]) => [p.civilite, p.prenom, p.nom].filter(Boolean).join(" ");

/** La fiche d'un mandat : propriétaire, honoraires, IBAN, espace en ligne, logements. */
export function FicheMandat({ x, siens, libres, gerer, accesActif }: { x: Mandat; siens: LotCourt[]; libres: LotCourt[]; gerer: boolean; accesActif: boolean }) {
  return (
    <Carte className="grid gap-x-10 gap-y-4 lg:grid-cols-[1fr_1fr]">
      <div>
        <h3 className="flex flex-wrap items-center gap-3 text-xl font-semibold">{nomProprietaire(x.proprietaires)}<Etat ton="marque">Mandat n° {x.numero}</Etat></h3>
        <p className="mt-1 text-[15px] text-zinc">
          Depuis le {dateLongue(x.date_debut)}. Honoraires : {taux(x.taux_honoraires)} % HT sur le {libelleBase(x.base_honoraires)} encaissé.
        </p>
        <p className="mt-1 text-[15px] text-zinc">{exempleBase(x.base_honoraires, Number(x.taux_honoraires))} Dépôt de garantie : {libelleDetenteur(x.depot_garantie_detenteur)}.</p>
        <p className="mt-2 text-[15px]">{x.proprietaires.iban_fin ? `Reversements sur l'IBAN se terminant par ${x.proprietaires.iban_fin}.` : "IBAN du propriétaire à renseigner pour ses virements."}</p>
        <p className="mt-2 text-[15px]">{siens.length ? `Logements : ${siens.map((s) => s.designation).join(", ")}.` : "Aucun logement rattaché."}</p>
      </div>
      <div className="space-y-5">
      {gerer && (
        <details className="rounded-2xl bg-lave p-4">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">Base des honoraires et dépôt de garantie<span className="sr-only"> du mandat n° {x.numero}</span></summary>
          <Formulaire action={modifierOptionsMandat} envoyer="Enregistrer" className="mt-3">
            <input type="hidden" name="mandat" value={x.id} />
            <ChoixOptionsMandat base={x.base_honoraires} detenteur={x.depot_garantie_detenteur} />
          </Formulaire>
        </details>
      )}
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
            {accesActif
              ? "Un lien est actif : il voit ses logements, ses loyers et ses comptes rendus de gestion. Un nouveau lien remplace le précédent."
              : "Donnez-lui un lien personnel : il suit ses logements, ses loyers et télécharge ses comptes rendus de gestion, sans compte ni mot de passe."}
          </p>
          <Formulaire action={creerAccesProprietaire} envoyer={accesActif ? "Créer un nouveau lien" : "Créer le lien"} className="mt-3">
            <input type="hidden" name="proprietaire" value={x.proprietaires.id} />
            {x.proprietaires.email && (
              <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" name="envoyer" defaultChecked className="h-4 w-4 accent-email" />Envoyer le lien à {x.proprietaires.email}<span className="sr-only"> (mandat n° {x.numero})</span></label>
            )}
          </Formulaire>
          {accesActif && (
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
  );
}
