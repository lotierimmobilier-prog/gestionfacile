import Link from "next/link";
import { notFound } from "next/navigation";
import { ChampsAdresse } from "@/components/champs-adresse";
import { ChoixProprietaire } from "@/components/choix-proprietaire";
import { Formulaire } from "@/components/formulaires";
import { Champ, Partie, classeSaisie } from "@/components/ui";
import { enregistrerLogement } from "@/lib/actions-depenses";
import { filtreSortieNonPassee } from "@/lib/bail-en-cours";
import { aujourdhuiParis } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Lot } from "@/lib/types";

export const metadata = { title: "Fiche du logement" };

const TYPES = { appartement: "Appartement", maison: "Maison", chambre: "Chambre", garage: "Garage", parking: "Parking",
  local_commercial: "Local commercial", bureau: "Bureau", autre: "Autre" };

export default async function FicheLogement({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await contexte();
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("lots").select("*").eq("id", id).maybeSingle();
  const { data: immeublesLus } = await supabase.from("immeubles").select("id, nom").order("nom");
  const lot = data as Lot | null;
  if (!lot) notFound();
  const lecture = !peutGerer(c.role) || lot.est_demo;
  // Compte d'agence : le propriétaire (mandant) du logement se choisit parmi les mandats, ou se crée ici.
  const pro = c.plan.edition === "pro";
  const [{ data: mandatsLus }, { count: nbBaux }] = pro ? await Promise.all([
    supabase.from("mandats").select("id, numero, proprietaires(civilite, prenom, nom, email)").eq("organisation_id", c.organisation.id).order("numero"),
    // Seule une location EN COURS (bail actif, sortie non passée) fige le propriétaire : même règle que rattacher_lot (SQL).
    supabase.from("baux").select("id", { count: "exact", head: true }).eq("lot_id", id).eq("est_demo", false).eq("statut", "actif").or(filtreSortieNonPassee(aujourdhuiParis())),
  ]) : [{ data: null }, { count: 0 }];
  const mandats = (mandatsLus ?? []) as unknown as { id: string; numero: number; proprietaires: { civilite: string | null; prenom: string; nom: string; email: string | null } }[];
  const mandatActuel = (lot as { mandat_id?: string | null }).mandat_id ?? "";

  return (
    <div className="space-y-8">
      <header className="px-1">
        <p className="text-[15px] font-semibold text-email"><Link href="/biens" className="underline-offset-4 hover:underline">Biens</Link></p>
        <h1 className="mt-2 text-[30px] sm:text-[40px]">{lot.designation}</h1>
      </header>
      <Partie titre="Fiche du logement">
        <Formulaire action={enregistrerLogement} envoyer="Enregistrer la fiche" className="max-w-2xl">
          <fieldset disabled={lecture} className="space-y-4">
            <input type="hidden" name="id" value={lot.id} />
            <Champ libelle="Désignation"><input name="designation" required defaultValue={lot.designation} className={classeSaisie} /></Champ>
            <ChampsAdresse defaut={lot} />
            {(immeublesLus ?? []).length > 0 && (
              <Champ libelle="Immeuble" aide="Facultatif : regroupe ce logement avec les autres logements du même immeuble. Gérez vos immeubles depuis la page Immeubles.">
                <select name="immeuble" defaultValue={(lot as { immeuble_id?: string | null }).immeuble_id ?? ""} className={classeSaisie}>
                  <option value="">Aucun immeuble</option>
                  {(immeublesLus ?? []).map((m) => <option key={m.id as string} value={m.id as string}>{m.nom as string}</option>)}
                </select>
              </Champ>
            )}
            {pro && (
              <div className="rounded-2xl bg-lave p-4">
                <h3 className="font-semibold">Propriétaire du logement</h3>
                <p className="mt-1 text-[15px] text-zinc">Le logement est géré pour le compte d'un propriétaire : ses loyers lui sont reversés dans le compte rendu de gestion. Choisissez un propriétaire existant, ou créez-le ici.</p>
                <input type="hidden" name="mandat_avant" value={mandatActuel} />
                <div className="mt-3">
                  <p className="mb-1.5 font-semibold">Propriétaire existant</p>
                  {nbBaux ? <p className="mb-2 text-[15px] text-zinc">Une location est déjà en cours : le propriétaire ne se change plus depuis cette fiche.</p> : null}
                  <ChoixProprietaire valeur={mandatActuel} desactive={Boolean(nbBaux)}
                    options={mandats.map((m) => ({ mandatId: m.id, numero: m.numero, email: m.proprietaires.email, nom: [m.proprietaires.civilite, m.proprietaires.prenom, m.proprietaires.nom].filter(Boolean).join(" ") }))} />
                </div>
                {!nbBaux && (
                  <details className="mt-3">
                    <summary className="min-h-11 cursor-pointer content-center font-semibold text-email">Le propriétaire n'est pas dans la liste ? Le créer</summary>
                    <div className="mt-3 space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Champ libelle="Prénom"><input name="nouveau_prenom" autoComplete="off" className={classeSaisie} /></Champ>
                        <Champ libelle="Nom ou raison sociale"><input name="nouveau_nom" autoComplete="off" className={classeSaisie} /></Champ>
                      </div>
                      <Champ libelle="Adresse e-mail" aide="Elle sert à lui envoyer ses comptes rendus de gestion."><input name="nouveau_email" type="email" autoComplete="off" className={classeSaisie} /></Champ>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Champ libelle="Mandat pris effet le"><input name="nouveau_date" type="date" className={classeSaisie} /></Champ>
                        <Champ libelle="Honoraires de gestion (% HT)"><input name="nouveau_taux" inputMode="decimal" placeholder="7" className={classeSaisie} /></Champ>
                      </div>
                      <p className="text-[15px] text-zinc">Dès que le nom est rempli, l'enregistrement de la fiche crée le propriétaire et son mandat au registre, puis y rattache ce logement.</p>
                    </div>
                  </details>
                )}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-3">
              <Champ libelle="Type de bien">
                <select name="type" defaultValue={lot.type} className={classeSaisie}>{Object.entries(TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              </Champ>
              <Champ libelle="Surface habitable (m²)"><input name="surface" inputMode="decimal" defaultValue={lot.surface_m2 ?? ""} className={classeSaisie} /></Champ>
              <Champ libelle="Pièces principales"><input name="pieces" type="number" min={1} defaultValue={lot.nb_pieces ?? ""} className={classeSaisie} /></Champ>
            </div>
            <Champ libelle="Référence fiscale du logement" aide="Le numéro fiscal du local (invariant), indiqué sur votre avis de taxe foncière. Facultatif ; il se reprend tout seul d'un bail signé avec Signabail.">
              <input name="reference_fiscale" autoComplete="off" placeholder="Ex. 69123A456789" defaultValue={(lot as { reference_fiscale?: string | null }).reference_fiscale ?? ""} className={classeSaisie} />
            </Champ>
            <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" name="meuble" defaultChecked={lot.meuble} className="h-4 w-4 accent-email" />Logement loué meublé</label>
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Classe du DPE" aide="La lettre du diagnostic de performance énergétique. Pour un logement classé F ou G, la loi interdit d'augmenter le loyer : Quittancio refusera la révision.">
                <select name="dpe_classe" defaultValue={lot.dpe_classe ?? ""} className={classeSaisie}>
                  <option value="">Non renseignée</option>
                  {["A", "B", "C", "D", "E", "F", "G"].map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </Champ>
              <Champ libelle="Date du DPE"><input name="dpe_date" type="date" defaultValue={lot.dpe_date ?? ""} className={classeSaisie} /></Champ>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Prix d'achat (€)" aide="Frais compris (notaire, agence) : ce que le bien a réellement coûté. Facultatif : il sert uniquement à calculer la rentabilité dans les rapports.">
                <input name="prix_achat" inputMode="decimal" placeholder="185000" defaultValue={lot.prix_achat_cents ? (lot.prix_achat_cents / 100).toFixed(2).replace(".", ",") : ""} className={classeSaisie} />
              </Champ>
              <Champ libelle="Date d'achat"><input name="date_achat" type="date" defaultValue={lot.date_achat ?? ""} className={classeSaisie} /></Champ>
            </div>
          </fieldset>
        </Formulaire>
        {lot.est_demo && <p className="mt-4 text-[15px] text-zinc">Ce logement est un exemple : sa fiche ne se modifie pas.</p>}
      </Partie>
    </div>
  );
}
