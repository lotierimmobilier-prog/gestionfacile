import { DeclarationReprise } from "@/components/reprise-historique-formulaires";
import { Formulaire } from "@/components/formulaires";
import { AffichageSolde } from "@/components/solde-location";
import { Champ, classeSaisie } from "@/components/ui";
import { annulerRepriseHistorique } from "@/lib/actions-reprise-historique";
import { euros } from "@/lib/argent";
import { aujourdhuiParis, dateLongue, moisAnnee } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { moisPrecedent, phraseSoldeReprise } from "@/lib/reprise-historique";
import { contexte } from "@/lib/session";
import { getSoldeLocation } from "@/lib/solde-location";
import { supabaseServeur } from "@/lib/supabase/serveur";

type Reprise = { id: string; origine: "creation" | "declaration"; jusqu_au: string; nb_echeances: number; loyers_cents: number; encaisse_cents: number; solde_cents: number };

/**
 * En-tête de la fiche location : le solde (« En retard (échu) », « À venir (appelé, non échu) »), puis la reprise de l'historique :
 * ce qui a été repris à l'entrée du bail, la déclaration des loyers antérieurs comme réglés avant la gestion, et son annulation.
 */
export async function RepriseHistorique({ bailId }: { bailId: string }) {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const aujourdhui = aujourdhuiParis();
  const [solde, { data: lue }, { data: bail }] = await Promise.all([
    getSoldeLocation(supabase, bailId),
    supabase.from("reprises_historique").select("id, origine, jusqu_au, nb_echeances, loyers_cents, encaisse_cents, solde_cents").eq("bail_id", bailId).is("annulee_le", null).maybeSingle(),
    supabase.from("baux").select("date_debut, statut").eq("id", bailId).maybeSingle(),
  ]);
  const reprise = lue as Reprise | null;
  const gerer = peutGerer(c.role);
  const dateSolde = reprise ? (reprise.jusqu_au < aujourdhui ? reprise.jusqu_au : aujourdhui) : aujourdhui;
  return (
    <>
      <div className="mt-2 text-lg text-zinc">
        <AffichageSolde solde={solde} />
        {solde.avanceCents > 0 && <span className="chiffres block text-[15px] text-email">Elle sera déduite des prochains loyers.</span>}
      </div>
      {(reprise || (gerer && bail)) && (
        <details className="mt-4 max-w-3xl rounded-2xl border border-filet bg-page p-4" open={Boolean(reprise)}>
          <summary className="cursor-pointer text-[16px] font-semibold">
            {reprise ? "Repris (antérieur à la gestion)" : "Loyers antérieurs à la gestion"}
          </summary>
          <div className="mt-4 space-y-4 text-[15px]">
            {reprise ? (
              <>
                <p>
                  {reprise.origine === "creation"
                    ? `${reprise.nb_echeances} mois de loyer, jusqu'à ${moisAnnee(reprise.jusqu_au)}, n'ont pas été appelés : ce bail a été repris en cours.`
                    : `${reprise.nb_echeances} loyer${reprise.nb_echeances > 1 ? "s" : ""} (${euros(reprise.loyers_cents)}), jusqu'à ${moisAnnee(reprise.jusqu_au)}, ont été déclarés réglés avant la gestion.`}{" "}
                  Ils ne comptent ni en retard, ni en encaissements, ni dans les honoraires, les comptes rendus de gestion ou les rapports fiscaux, et aucune relance n'est faite pour eux.
                </p>
                <p className="font-semibold">{phraseSoldeReprise(reprise.solde_cents, dateSolde)}</p>
                {gerer && (
                  <Formulaire action={annulerRepriseHistorique} envoyer="Annuler cette reprise d'historique" className="max-w-xl space-y-3">
                    <input type="hidden" name="reprise" value={reprise.id} />
                    <p className="text-zinc">
                      Annuler remet les loyers antérieurs dans les échéances du locataire : ils redeviendront dus (et en retard s'ils ne sont pas payés). Les écritures comptables
                      sont contrepassées puis réécrites, jamais modifiées. L'annulation est refusée si une période comptable est clôturée ou si un paiement a déjà été imputé sur le solde de reprise.
                    </p>
                    <Champ libelle="Motif (facultatif)"><input name="motif" maxLength={200} className={classeSaisie} /></Champ>
                    <label className="flex items-start gap-3">
                      <input type="checkbox" name="confirmer" className="mt-1 h-5 w-5 accent-(--color-email)" />
                      <span>Je confirme l'annulation de cette reprise d'historique.</span>
                    </label>
                  </Formulaire>
                )}
              </>
            ) : (
              <>
                <p className="text-zinc">
                  Si ce locataire était déjà là avant que vous gériez ce bail dans Quittancio et que des loyers anciens apparaissent « en retard » alors qu'ils étaient réglés,
                  déclarez-les réglés avant la gestion. Vous avez un récapitulatif à confirmer ; la déclaration est annulable. Date d'entrée : {bail ? dateLongue(bail.date_debut as string) : ""}.
                </p>
                <DeclarationReprise bailId={bailId} moisDefaut={moisPrecedent(aujourdhui)} moisMax={aujourdhui.slice(0, 7)} moisMin={(bail?.date_debut as string).slice(0, 7)} aujourdhui={aujourdhui} />
              </>
            )}
          </div>
        </details>
      )}
    </>
  );
}
