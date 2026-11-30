import { ChampFichier } from "@/components/champ-fichier";
import { OptionsCible, type CibleImmeuble, type CibleLot, type CibleMandat } from "@/components/choix-cible-depense";
import { VisionneusePdf } from "@/components/visionneuse-pdf";
import { Formulaire } from "@/components/formulaires";
import { Champ, Etat, Message, Partie, classeSaisie } from "@/components/ui";
import { annulerDepense, annulerReaffectation, enregistrerDepense, reaffecterDepense } from "@/lib/actions-depenses";
import { euros } from "@/lib/argent";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import { PHOTO_MAX_OCTETS } from "@/lib/photo-pdf";
import { CATEGORIES_DEPENSE, libelleCategorie, type Depense } from "@/lib/depenses";
import { peutGerer } from "@/lib/droits";
import { lotsASaisir } from "@/lib/lots-actifs";
import { MOTIFS_A_REAFFECTER } from "@/lib/rapports-agence";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Lot } from "@/lib/types";

export const metadata = { title: "Dépenses" };

type LigneAReaffecter = { id: string; date_paiement: string; libelle: string; fournisseur: string | null; montant_cents: number; categorie: string; motif: string };

export default async function Depenses() {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const annee = aujourdhuiParis().slice(0, 4);
  const agence = c.organisation.type === "agence";
  const [{ data: d }, { data: l }] = await Promise.all([
    supabase.from("depenses").select("*").eq("organisation_id", c.organisation.id).order("date_paiement", { ascending: false }).limit(200),
    supabase.from("lots").select("id, designation, est_demo, statut, mandat_id, immeuble_id").eq("organisation_id", c.organisation.id).order("created_at"),
  ]);
  const depenses = (d ?? []) as Depense[];
  const lots = ((l ?? []) as (Pick<Lot, "id" | "designation" | "est_demo" | "statut" | "immeuble_id"> & { mandat_id: string | null })[]).filter((x) => !x.est_demo);
  // Le menu de saisie ne propose que les logements en gestion ; les dépenses déjà enregistrées gardent le nom de leur logement, même vendu.
  const lotsAChoisir = lotsASaisir(lots);
  const nomLot = (id: string | null) => lots.find((x) => x.id === id)?.designation;
  const deLAnnee = depenses.filter((x) => !x.annulee_le && x.date_paiement.startsWith(annee));
  const total = deLAnnee.reduce((s, x) => s + x.montant_cents, 0);
  const recuperable = deLAnnee.filter((x) => x.recuperable).reduce((s, x) => s + x.montant_cents, 0);
  const gerer = peutGerer(c.role);

  // Compte agence : propriétaires, immeubles, dépenses à réaffecter et réaffectations en cours (annulables).
  let mandats: CibleMandat[] = [], immeubles: CibleImmeuble[] = [], aReaffecter: LigneAReaffecter[] = [];
  const reaffectees = new Set<string>();
  if (agence) {
    const [{ data: m }, { data: i }, { data: r }, { data: h }] = await Promise.all([
      supabase.from("mandats").select("id, numero, proprietaires(prenom, nom)").eq("organisation_id", c.organisation.id).order("numero"),
      supabase.from("immeubles").select("id, nom").eq("organisation_id", c.organisation.id).order("nom"),
      supabase.rpc("depenses_a_reaffecter", { p_org: c.organisation.id }),
      supabase.from("depenses_reaffectations").select("depense_id").eq("organisation_id", c.organisation.id).is("annule_le", null),
    ]);
    mandats = ((m ?? []) as unknown as { id: string; numero: number; proprietaires: { prenom: string; nom: string } }[])
      .map((x) => ({ id: x.id, numero: x.numero, proprietaire: [x.proprietaires?.prenom, x.proprietaires?.nom].filter(Boolean).join(" ") }));
    immeubles = (i ?? []) as CibleImmeuble[];
    aReaffecter = (r ?? []) as LigneAReaffecter[];
    for (const x of (h ?? []) as { depense_id: string }[]) reaffectees.add(x.depense_id);
  }
  const cibles: CibleLot[] = lotsAChoisir;
  const cibleDe = (x: Depense) => {
    if (!agence) return nomLot(x.lot_id) ?? "";
    if (x.lot_id) { const m = mandats.find((y) => y.id === lots.find((z) => z.id === x.lot_id)?.mandat_id); return `${nomLot(x.lot_id) ?? ""}${m ? ` (${m.proprietaire})` : ""}`; }
    if (x.frais_agence) return "frais propres à l'agence";
    if (x.mandat_id) { const m = mandats.find((y) => y.id === x.mandat_id); return m ? `tous les logements de ${m.proprietaire}` : "un propriétaire"; }
    if (x.immeuble_id) return `immeuble ${immeubles.find((y) => y.id === x.immeuble_id)?.nom ?? ""}`;
    return "";
  };
  const aReaffecterIds = new Set(aReaffecter.map((x) => x.id));
  const totalAReaffecter = aReaffecter.reduce((s, x) => s + x.montant_cents, 0);
  const choixCible = (nom: string) => (
    <select name={nom} className={classeSaisie} defaultValue="" required>
      <OptionsCible lots={cibles} immeubles={immeubles} mandats={mandats} />
    </select>
  );

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Dépenses</h1>
        <p className="chiffres mt-2 text-lg text-zinc">
          {deLAnnee.length === 0 ? `Aucune dépense enregistrée en ${annee}.`
            : `${euros(total)} en ${annee}, dont ${euros(recuperable)} récupérables auprès de vos locataires.`}
        </p>
      </header>

      {agence && aReaffecter.length > 0 && (
        <Partie titre={`${aReaffecter.length} dépense${aReaffecter.length > 1 ? "s" : ""} à réaffecter`} id="a-reaffecter">
          <Message ton="alerte">
            {aReaffecter.length > 1 ? "Ces dépenses ont été saisies" : "Cette dépense a été saisie"} pour « Tous » ({euros(totalAReaffecter)} au total), à une époque où les propriétaires n'étaient pas séparés.
            Elles ne sont imputées à aucun propriétaire : elles n'entrent ni dans les rapports par propriétaire ni dans les comptes rendus de gestion. Rattachez chacune à un logement, un immeuble, un propriétaire ou aux frais de l'agence.
          </Message>
          <ul className="mt-4 divide-y divide-filet">
            {aReaffecter.map((x) => (
              <li key={x.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <div className="min-w-0">
                    <h3 className="font-semibold">{x.libelle}</h3>
                    <p className="text-sm text-zinc">{dateLongue(x.date_paiement)}, {libelleCategorie(x.categorie).toLowerCase()}{x.fournisseur ? `, ${x.fournisseur}` : ""}. {MOTIFS_A_REAFFECTER[x.motif] ?? ""}.</p>
                  </div>
                  <p className="chiffres font-semibold">{euros(x.montant_cents)}</p>
                </div>
                {gerer && (
                  <Formulaire action={reaffecterDepense} envoyer="Réaffecter la dépense" className="mt-3 max-w-xl">
                    <input type="hidden" name="depense" value={x.id} />
                    <Champ libelle="Imputer cette dépense à" aide="Vous pourrez annuler cette réaffectation ; elle est tracée, et l'écriture comptable est contrepassée, jamais modifiée.">{choixCible("cible")}</Champ>
                  </Formulaire>
                )}
              </li>
            ))}
          </ul>
        </Partie>
      )}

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
              {agence ? (
                <Champ libelle="Dépense imputée à" aide="Vous gérez pour le compte de plusieurs propriétaires : une dépense n'est jamais partagée entre eux. Un propriétaire : elle est répartie entre ses seuls logements et figure dans son compte rendu de gestion. Un logement ou un immeuble : elle lui est imputée. Frais propres à l'agence : elle n'est imputée à aucun propriétaire.">
                  {choixCible("cible")}
                </Champ>
              ) : (
                <Champ libelle="Logement concerné" aide="Laissez « Tous » pour une dépense commune : elle est répartie entre vos logements en gestion, à parts égales ou au prorata du prix d'achat ou de la surface quand ils sont renseignés. Une charge récupérable doit être rattachée à son logement pour entrer dans sa régularisation.">
                  <select name="lot" className={classeSaisie} defaultValue="">
                    <option value="">Tous</option>
                    {lotsAChoisir.map((x) => <option key={x.id} value={x.id}>{x.designation}</option>)}
                  </select>
                </Champ>
              )}
            </div>
            <Champ libelle="Fournisseur"><input name="fournisseur" className={classeSaisie} /></Champ>
            <div>
              <ChampFichier nom="fichier" libelle="Facture (PDF ou photo, facultatif)" accept="application/pdf,.pdf,image/jpeg,image/png,image/webp" maxOctets={PHOTO_MAX_OCTETS} className={classeSaisie} />
              <p className="mt-1 text-sm text-zinc">Une photo est transformée en PDF léger, sans sa position GPS. La facture est aussi rangée dans « Documents »{agence ? ", avec le logement concerné quand il y en a un" : ", avec le logement concerné"}.</p>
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
                    {cibleDe(x) ? `, ${cibleDe(x)}` : ""}{x.fournisseur ? `, ${x.fournisseur}` : ""}
                  </p>
                </div>
                {x.document_id && (
                  <span className="flex items-center gap-1 text-sm">
                    <VisionneusePdf src={`/documents/${x.document_id}/voir`} nom={`facture, ${x.libelle}`} className="rounded-full px-3 py-2 font-semibold text-email hover:bg-email-pale" />
                    <a href={`/documents/${x.document_id}/telecharger`} className="rounded-full px-3 py-2 font-semibold text-email hover:bg-email-pale">Télécharger<span className="sr-only"> la facture {x.libelle}</span></a>
                  </span>
                )}
                {agence && x.frais_agence && !x.annulee_le && <Etat ton="neutre">Frais de l'agence</Etat>}
                {agence && aReaffecterIds.has(x.id) && !x.annulee_le && <Etat ton="alerte">À réaffecter</Etat>}
                {x.recuperable && !x.annulee_le && <Etat ton="marque">Récupérable</Etat>}
                <p className={`chiffres font-semibold ${x.annulee_le ? "text-zinc line-through" : ""}`}>{euros(x.montant_cents)}</p>
                {agence && gerer && reaffectees.has(x.id) && !x.annulee_le && (
                  <form action={annulerReaffectation}>
                    <input type="hidden" name="depense" value={x.id} />
                    <button aria-label={`Annuler la réaffectation de la dépense ${x.libelle}`} className="rounded-full px-3 py-2 text-sm font-semibold text-email hover:bg-email-pale">Annuler la réaffectation</button>
                  </form>
                )}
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
