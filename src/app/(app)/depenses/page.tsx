import { ChampFichier } from "@/components/champ-fichier";
import { VisionneusePdf } from "@/components/visionneuse-pdf";
import { Formulaire } from "@/components/formulaires";
import { Champ, Etat, Partie, classeSaisie } from "@/components/ui";
import { annulerDepense, enregistrerDepense } from "@/lib/actions-depenses";
import { euros } from "@/lib/argent";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import { PHOTO_MAX_OCTETS } from "@/lib/photo-pdf";
import { CATEGORIES_DEPENSE, libelleCategorie, type Depense } from "@/lib/depenses";
import { peutGerer } from "@/lib/droits";
import { lotsASaisir } from "@/lib/lots-actifs";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Lot } from "@/lib/types";

export const metadata = { title: "Dépenses" };

export default async function Depenses() {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const annee = aujourdhuiParis().slice(0, 4);
  const [{ data: d }, { data: l }] = await Promise.all([
    supabase.from("depenses").select("*").eq("organisation_id", c.organisation.id).order("date_paiement", { ascending: false }).limit(200),
    supabase.from("lots").select("id, designation, est_demo, statut").eq("organisation_id", c.organisation.id).order("created_at"),
  ]);
  const depenses = (d ?? []) as Depense[];
  const lots = ((l ?? []) as Pick<Lot, "id" | "designation" | "est_demo" | "statut">[]).filter((x) => !x.est_demo);
  // Le menu de saisie ne propose que les logements en gestion ; les dépenses déjà enregistrées gardent le nom de leur logement, même vendu.
  const lotsAChoisir = lotsASaisir(lots);
  const nomLot = (id: string | null) => lots.find((x) => x.id === id)?.designation;
  const deLAnnee = depenses.filter((x) => !x.annulee_le && x.date_paiement.startsWith(annee));
  const total = deLAnnee.reduce((s, x) => s + x.montant_cents, 0);
  const recuperable = deLAnnee.filter((x) => x.recuperable).reduce((s, x) => s + x.montant_cents, 0);
  const gerer = peutGerer(c.role);

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Dépenses</h1>
        <p className="chiffres mt-2 text-lg text-zinc">
          {deLAnnee.length === 0 ? `Aucune dépense enregistrée en ${annee}.`
            : `${euros(total)} en ${annee}, dont ${euros(recuperable)} récupérables auprès de vos locataires.`}
        </p>
      </header>

      {gerer && (
        <Partie titre="Ajouter une dépense" id="ajouter">
          <Formulaire action={enregistrerDepense} envoyer="Enregistrer la dépense" className="max-w-2xl">
            <Champ libelle="Dépense"><input name="libelle" required maxLength={200} placeholder="Entretien de la chaudière" className={classeSaisie} /></Champ>
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Montant payé (€)"><input name="montant" inputMode="decimal" required placeholder="180" className={classeSaisie} /></Champ>
              <Champ libelle="Date du paiement"><input name="date" type="date" required defaultValue={aujourdhuiParis()} max={aujourdhuiParis()} className={classeSaisie} /></Champ>
              <Champ libelle="Catégorie" aide="Elle dit si la dépense se récupère auprès du locataire. Les charges récupérables entrent dans la régularisation annuelle des charges.">
                <select name="categorie" className={classeSaisie} defaultValue="travaux">
                  {CATEGORIES_DEPENSE.map((g) => (
                    <optgroup key={g.groupe} label={g.groupe}>{g.categories.map((x) => <option key={x.code} value={x.code}>{x.libelle}</option>)}</optgroup>
                  ))}
                </select>
              </Champ>
              <Champ libelle="Logement concerné" aide="Laissez « Tous » pour une dépense commune : elle est répartie entre vos logements en gestion, à parts égales ou au prorata du prix d'achat ou de la surface quand ils sont renseignés. Une charge récupérable doit être rattachée à son logement pour entrer dans sa régularisation.">
                <select name="lot" className={classeSaisie} defaultValue="">
                  <option value="">Tous</option>
                  {lotsAChoisir.map((x) => <option key={x.id} value={x.id}>{x.designation}</option>)}
                </select>
              </Champ>
            </div>
            <Champ libelle="Fournisseur"><input name="fournisseur" className={classeSaisie} /></Champ>
            <div>
              <ChampFichier nom="fichier" libelle="Facture (PDF ou photo, facultatif)" accept="application/pdf,.pdf,image/jpeg,image/png,image/webp" maxOctets={PHOTO_MAX_OCTETS} className={classeSaisie} />
              <p className="mt-1 text-sm text-zinc">Une photo est transformée en PDF léger, sans sa position GPS. La facture est aussi rangée dans « Documents », avec le logement concerné.</p>
            </div>
          </Formulaire>
        </Partie>
      )}

      {depenses.length > 0 && (
        <Partie titre="Dépenses enregistrées">
          <ul className="divide-y divide-filet">
            {depenses.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3.5 first:pt-0 last:pb-0">
                <div className={`min-w-0 flex-1 basis-64 ${x.annulee_le ? "text-zinc line-through" : ""}`}>
                  <h3 className="font-semibold">{x.libelle}</h3>
                  <p className="text-sm text-zinc">
                    {dateLongue(x.date_paiement)}, {libelleCategorie(x.categorie).toLowerCase()}
                    {nomLot(x.lot_id) ? `, ${nomLot(x.lot_id)}` : ""}{x.fournisseur ? `, ${x.fournisseur}` : ""}
                  </p>
                </div>
                {x.document_id && (
                  <span className="flex items-center gap-1 text-sm">
                    <VisionneusePdf src={`/documents/${x.document_id}/voir`} nom={`facture, ${x.libelle}`} className="rounded-full px-3 py-2 font-semibold text-email hover:bg-email-pale" />
                    <a href={`/documents/${x.document_id}/telecharger`} className="rounded-full px-3 py-2 font-semibold text-email hover:bg-email-pale">Télécharger<span className="sr-only"> la facture {x.libelle}</span></a>
                  </span>
                )}
                {x.recuperable && !x.annulee_le && <Etat ton="marque">Récupérable</Etat>}
                <p className={`chiffres font-semibold ${x.annulee_le ? "text-zinc line-through" : ""}`}>{euros(x.montant_cents)}</p>
                {x.annulee_le ? <Etat>Annulée</Etat> : gerer && (
                  <form action={annulerDepense}>
                    <input type="hidden" name="depense" value={x.id} />
                    <button aria-label={`Annuler la dépense ${x.libelle}`} className="rounded-full px-3 py-2 text-sm font-semibold text-tampon hover:bg-tampon-pale">Annuler</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </Partie>
      )}
    </div>
  );
}
