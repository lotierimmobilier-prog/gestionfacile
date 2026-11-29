import Link from "next/link";
import { notFound } from "next/navigation";
import { Formulaire } from "@/components/formulaires";
import { Carte, Champ, Etat, LienBouton, Message, Partie, classeSaisie } from "@/components/ui";
import { ajouterRappelsReprise } from "@/lib/actions-reprise";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { lireLocation, nomLocataires } from "@/lib/locations";
import { BENEFICIAIRES, MODES_REMISE, erreurReprise, lireParametresReprise, planningReprise } from "@/lib/reprise";
import { contexte } from "@/lib/session";

export const metadata = { title: "Congé du bailleur : reprise ou vente" };

export default async function Reprise({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, q, c] = await Promise.all([params, searchParams, contexte()]);
  const location = await lireLocation(id);
  if (!location) notFound();
  const possible = location.statut === "actif" && (location.type === "vide" || location.type === "meuble");
  const p = lireParametresReprise(q);
  const planning = possible && (location.type === "vide" || location.type === "meuble")
    ? planningReprise({ motif: p.motif, type: location.type, dateDebut: location.date_debut, dateFin: location.date_fin, societe: c.organisation.type === "sci", aujourdhui: aujourdhuiParis(), remise: p.remise }) : null;
  const demande = "beneficiaire" in q;
  const manque = demande && possible ? erreurReprise(p, location.type === "meuble" ? "meuble" : "vide") : null;
  const requete = new URLSearchParams(Object.entries({ motif: p.motif, prix: p.prixCents ? String(p.prixCents / 100) : "", conditions: p.conditions, beneficiaire: p.beneficiaire, nom: p.nom, adresse: p.adresse, mode: p.mode, remise: p.remise ?? "", age65: p.age65 ? "1" : "" }).filter(([, v]) => v)).toString();
  const gerer = peutGerer(c.role);

  return (
    <div className="space-y-8">
      <header className="px-1">
        <p className="text-[15px]"><Link href={`/locations/${id}`} className="font-semibold text-email underline-offset-4 hover:underline">Retour à la location</Link></p>
        <h1 className="mt-2 text-[32px] sm:text-[44px]">Congé du bailleur : reprise ou vente</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">{nomLocataires(location)}, {location.lot.designation}. La lettre de congé et le planning à respecter, date par date. Pour une vente, le prix proposé au locataire.</p>
      </header>

      {!possible ? (
        <Message ton="alerte">Le congé pour reprise concerne une location vide ou meublée en cours. Ce n'est pas le cas de cette location.</Message>
      ) : (
        <>
          <Message ton="ok">Projet à faire valider par un juriste avant envoi : la lettre suit la loi du 6 juillet 1989 (art. {location.type === "meuble" ? "25-8" : "15"}) ; le congé pour vendre doit aussi reproduire le texte du II de l'article 15, que vous joignez au courrier. Mais un congé irrégulier est nul. Le congé doit être envoyé par recommandée avec avis de réception, par commissaire de justice ou remis en main propre contre émargement : un simple e-mail n'a aucune valeur.</Message>

          <Partie titre="Votre projet" id="projet">
            <form method="get" className="max-w-2xl space-y-4">
              <Champ libelle="Motif du congé">
                <select name="motif" defaultValue={p.motif} className={classeSaisie}><option value="reprise">Reprise pour habiter (moi ou un proche)</option><option value="vente">Vente du logement</option></select>
              </Champ>
              <fieldset className="space-y-4 rounded-2xl border border-filet p-4">
                <legend className="px-1 text-[15px] font-semibold">Si vous vendez</legend>
                {location.type === "vide" ? (
                  <>
                    <p className="text-[15px] text-zinc">Le congé pour vendre un logement loué vide vaut <strong className="text-encre">offre de vente au locataire</strong>, au prix que vous indiquez. Il peut l'accepter pendant les deux premiers mois du préavis.</p>
                    <Champ libelle="Prix de vente proposé au locataire (€)"><input name="prix" inputMode="decimal" defaultValue={p.prixCents ? String(p.prixCents / 100).replace(".", ",") : ""} placeholder="185 000" className={`${classeSaisie} max-w-56`} /></Champ>
                    <Champ libelle="Autres conditions de la vente (facultatif)" aide="Par exemple : logement vendu libre, frais de notaire à la charge de l'acquéreur."><textarea name="conditions" rows={2} maxLength={600} defaultValue={p.conditions} className={`${classeSaisie} py-2`} /></Champ>
                  </>
                ) : <p className="text-[15px] text-zinc">Un logement meublé n'ouvre pas d'offre de vente au locataire : la lettre indique seulement le motif de vente.</p>}
              </fieldset>
              <Champ libelle="Si vous reprenez : qui occupera le logement ?">
                <select name="beneficiaire" defaultValue={p.beneficiaire} className={classeSaisie}>{BENEFICIAIRES.map((b) => <option key={b.code} value={b.code}>{b.libelle}</option>)}</select>
              </Champ>
              <div className="grid gap-4 sm:grid-cols-2">
                <Champ libelle="Nom de cette personne (si ce n'est pas vous)"><input name="nom" defaultValue={p.nom} autoComplete="off" className={classeSaisie} /></Champ>
                <Champ libelle="Son adresse actuelle"><input name="adresse" defaultValue={p.adresse} autoComplete="off" className={classeSaisie} /></Champ>
              </div>
              <Champ libelle="Comment le congé sera-t-il remis ?">
                <select name="mode" defaultValue={p.mode} className={classeSaisie}>{MODES_REMISE.map((m) => <option key={m.code} value={m.code}>{m.libelle}</option>)}</select>
              </Champ>
              <Champ libelle="Date de remise prévue (laissez vide : la date conseillée)"><input name="remise" type="date" defaultValue={p.remise ?? ""} min={aujourdhuiParis()} className={`${classeSaisie} max-w-56`} /></Champ>
              <label className="flex items-start gap-3 text-[15px]"><input type="checkbox" name="age65" value="1" defaultChecked={p.age65} className="mt-1 h-5 w-5 accent-(--color-email)" /><span>Le locataire a plus de 65 ans</span></label>
              <button className="min-h-12 rounded-full bg-email px-6 font-semibold text-white hover:bg-email-fonce">Calculer le planning</button>
            </form>
          </Partie>

          {planning && demande && (
            <>
              {p.age65 && <Message ton="alerte">Un locataire de plus de 65 ans, aux ressources modestes, ne peut pas être congédié sans qu'un logement correspondant à ses besoins lui soit proposé, sauf si le bailleur a lui-même plus de 65 ans ou de faibles ressources (loi du 6 juillet 1989, art. 15 III). À faire vérifier avant tout envoi.</Message>}
              {c.organisation.type === "sci" && <Message ton="alerte">Votre compte est une société : la reprise n'est ouverte qu'à certains associés et sous conditions (société familiale). À faire valider.</Message>}
              {planning.reporte && <Message ton="alerte">Le préavis ne peut plus être respecté pour l'échéance la plus proche : le congé ne peut prendre effet qu'au {dateLongue(planning.echeance)}, après reconduction du bail.</Message>}
              <Partie titre="Planning à respecter" id="planning">
                <Carte>
                  <p className="text-lg">Fin du bail le <strong>{dateLongue(planning.echeance)}</strong>. Le locataire doit avoir reçu le congé <strong>au plus tard le {dateLongue(planning.limiteReception)}</strong> ({planning.preavisMois} mois avant).</p>
                  <ol className="mt-4 space-y-3">
                    {planning.jalons.map((j) => (
                      <li key={j.titre} className="flex flex-wrap gap-x-4 gap-y-1 border-t border-filet pt-3 first:border-0 first:pt-0">
                        <span className="chiffres w-44 shrink-0 font-semibold">{dateLongue(j.date)}</span>
                        <span className="min-w-0 flex-1 basis-60"><span className="font-semibold">{j.titre}</span>{j.limite && <> <Etat ton="alerte">Date limite</Etat></>}<br /><span className="text-[15px] text-zinc">{j.detail}</span></span>
                      </li>
                    ))}
                  </ol>
                </Carte>
              </Partie>
              {manque ? <Message ton="alerte">{manque}</Message> : gerer && (
                <div className="flex flex-wrap items-start gap-3">
                  <LienBouton href={`/locations/${id}/reprise/lettre?${requete}`} target="_blank">Télécharger la lettre de congé (PDF)</LienBouton>
                  <LienBouton href={`/locations/${id}/reprise/planning?${requete}`} target="_blank" ton="contour">Télécharger le planning (PDF)</LienBouton>
                  <Formulaire action={ajouterRappelsReprise} envoyer="Ajouter ces dates à mes tâches">
                    <input type="hidden" name="bail" value={id} /><input type="hidden" name="motif" value={p.motif} /><input type="hidden" name="prix" value={p.prixCents ? String(p.prixCents / 100) : ""} /><input type="hidden" name="conditions" value={p.conditions} /><input type="hidden" name="beneficiaire" value={p.beneficiaire} /><input type="hidden" name="nom" value={p.nom} />
                    <input type="hidden" name="adresse" value={p.adresse} /><input type="hidden" name="mode" value={p.mode} /><input type="hidden" name="remise" value={p.remise ?? ""} />
                  </Formulaire>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
