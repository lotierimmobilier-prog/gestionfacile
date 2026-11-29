import Link from "next/link";
import { notFound } from "next/navigation";
import { ChampFichier } from "@/components/champ-fichier";
import { Formulaire } from "@/components/formulaires";
import { Champ, Etat, Partie, classeSaisie } from "@/components/ui";
import { ajouterPieceIntervention, modifierIntervention, supprimerIntervention } from "@/lib/actions-travaux";
import { dateLongue } from "@/lib/dates";
import { formaterTaille, libelleCategorie } from "@/lib/depot-pdf";
import { peutGerer } from "@/lib/droits";
import { PHOTO_MAX_OCTETS } from "@/lib/photo-pdf";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import { NATURES_TRAVAUX, STATUTS_TRAVAUX, TON_STATUT, libelleNature, libelleStatut, type Contact, type Intervention } from "@/lib/travaux";

export const metadata = { title: "Intervention" };

export default async function FicheIntervention({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await contexte();
  const gerer = peutGerer(c.role);
  const supabase = await supabaseServeur();
  const { data: i } = await supabase.from("interventions").select("id, lot_id, bail_id, contact_id, titre, description, nature, statut, date_prevue, date_realisee, cout_cents, created_at").eq("id", id).eq("organisation_id", c.organisation.id).maybeSingle();
  if (!i) notFound();
  const x = i as Intervention;
  const [{ data: lot }, { data: k }, { data: d }] = await Promise.all([
    supabase.from("lots").select("designation").eq("id", x.lot_id).maybeSingle(),
    supabase.from("contacts").select("id, nom").eq("organisation_id", c.organisation.id).order("nom"),
    supabase.from("documents").select("id, nom, categorie, taille_octets, created_at").eq("intervention_id", id).order("created_at", { ascending: false }),
  ]);
  const contacts = (k ?? []) as Pick<Contact, "id" | "nom">[];
  const pieces = (d ?? []) as { id: string; nom: string; categorie: string; taille_octets: number; created_at: string }[];
  const cout = x.cout_cents === null ? "" : (x.cout_cents / 100).toFixed(2).replace(".", ",");

  return (
    <div className="space-y-10">
      <header className="px-1">
        <p className="text-[15px]"><Link href="/travaux" className="font-semibold text-email underline-offset-4 hover:underline">← Travaux et interventions</Link></p>
        <h1 className="mt-2 break-words text-3xl sm:text-[40px]">{x.titre}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-lg text-zinc">
          <Etat ton={TON_STATUT[x.statut] ?? "neutre"}>{libelleStatut(x.statut)}</Etat>
          {lot?.designation}, {libelleNature(x.nature).toLowerCase()}
          {x.date_realisee ? `, réalisée le ${dateLongue(x.date_realisee)}` : x.date_prevue ? `, prévue le ${dateLongue(x.date_prevue)}` : ""}
        </p>
      </header>

      <Partie titre="Photos et factures" id="pieces">
        {pieces.length === 0 ? <p className="text-zinc">Aucune pièce pour l'instant.</p> : (
          <ul className="divide-y divide-filet">
            {pieces.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0"><p className="break-words font-semibold">{p.nom}</p><p className="text-sm text-zinc">{libelleCategorie(p.categorie)}, {formaterTaille(p.taille_octets)}, déposé le {dateLongue(p.created_at.slice(0, 10))}</p></div>
                <a href={`/documents/${p.id}/telecharger`} className="inline-flex min-h-11 items-center rounded-full bg-email-pale px-4 text-[15px] font-semibold text-email hover:bg-email hover:text-white">Ouvrir<span className="sr-only"> {p.nom}</span></a>
              </li>
            ))}
          </ul>
        )}
        {gerer && (
          <Formulaire action={ajouterPieceIntervention} envoyer="Ajouter" className="mt-6 max-w-xl">
            <input type="hidden" name="intervention" value={x.id} />
            <p className="text-[15px] text-zinc">Une photo (prise sur le moment, si vous êtes sur téléphone) ou un PDF : facture, devis, rapport. Elle est rangée dans vos documents, au logement concerné.</p>
            <ChampFichier nom="fichier" libelle="Photo ou PDF" accept="application/pdf,.pdf,image/jpeg,image/png,image/webp" maxOctets={PHOTO_MAX_OCTETS} className={classeSaisie} />
            <Champ libelle="Type">
              <select name="categorie" defaultValue="autre" className={classeSaisie}>
                <option value="autre">Photo ou autre</option><option value="facture">Facture ou devis</option><option value="diagnostic">Diagnostic ou rapport</option>
              </select>
            </Champ>
          </Formulaire>
        )}
      </Partie>

      {gerer && (
        <Partie titre="Modifier l'intervention" id="modifier">
          <Formulaire action={modifierIntervention} envoyer="Enregistrer" className="max-w-2xl">
            <input type="hidden" name="id" value={x.id} />
            <Champ libelle="Que faut-il faire ?"><input name="titre" required maxLength={160} defaultValue={x.titre} className={classeSaisie} /></Champ>
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="État"><select name="statut" defaultValue={x.statut} className={classeSaisie}>{STATUTS_TRAVAUX.map((s) => <option key={s.code} value={s.code}>{s.libelle}</option>)}</select></Champ>
              <Champ libelle="Nature"><select name="nature" defaultValue={x.nature} className={classeSaisie}>{NATURES_TRAVAUX.map((n) => <option key={n.code} value={n.code}>{n.libelle}</option>)}</select></Champ>
              <Champ libelle="Qui intervient ?">
                <select name="contact" defaultValue={x.contact_id ?? ""} className={classeSaisie}>
                  <option value="">Pas encore choisi</option>{contacts.map((y) => <option key={y.id} value={y.id}>{y.nom}</option>)}
                </select>
              </Champ>
              <Champ libelle="Coût (€)"><input name="cout" inputMode="decimal" defaultValue={cout} className={classeSaisie} /></Champ>
              <Champ libelle="Date prévue"><input name="date_prevue" type="date" defaultValue={x.date_prevue ?? ""} className={classeSaisie} /></Champ>
              <Champ libelle="Date de réalisation" aide="Laissée vide, elle se remplit toute seule du jour où vous passez l'intervention à « Terminée »."><input name="date_realisee" type="date" defaultValue={x.date_realisee ?? ""} className={classeSaisie} /></Champ>
            </div>
            <Champ libelle="Détails"><textarea name="description" rows={3} maxLength={2000} defaultValue={x.description ?? ""} className={`${classeSaisie} py-3`} /></Champ>
          </Formulaire>
          <form action={supprimerIntervention} className="mt-4"><input type="hidden" name="id" value={x.id} />
            <button className="min-h-11 rounded-full px-4 text-[15px] font-semibold text-tampon hover:bg-tampon-pale">Supprimer l'intervention</button>
            <span className="ml-2 text-sm text-zinc">Les photos et factures restent dans vos documents.</span></form>
        </Partie>
      )}
    </div>
  );
}
