import Link from "next/link";
import { ChampFichier } from "@/components/champ-fichier";
import { Formulaire } from "@/components/formulaires";
import { Carte, Etat, Partie, classeSaisie } from "@/components/ui";
import { ajouterDocument, partagerDocument, supprimerDocument } from "@/lib/actions-documents";
import { dateLongue } from "@/lib/dates";
import { CATEGORIES, PDF_MAX_OCTETS, formaterTaille, libelleCategorie } from "@/lib/depot-pdf";
import { peutGerer } from "@/lib/droits";
import { lireLocations, nomLocataires } from "@/lib/locations";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Documents" };

type Doc = { id: string; bail_id: string | null; lot_id: string | null; categorie: string; nom: string; taille_octets: number; created_at: string; visible_locataire: boolean };

export default async function Documents({ searchParams }: { searchParams: Promise<{ categorie?: string; bail?: string }> }) {
  const q = await searchParams;
  const c = await contexte();
  const supabase = await supabaseServeur();
  const filtre = CATEGORIES.some((x) => x.code === q.categorie) ? q.categorie : null;
  let requete = supabase.from("documents").select("id, bail_id, lot_id, categorie, nom, taille_octets, created_at, visible_locataire").eq("organisation_id", c.organisation.id).order("created_at", { ascending: false }).limit(300);
  if (filtre) requete = requete.eq("categorie", filtre);
  const [{ data: d }, { data: s }, locations, { data: lots }] = await Promise.all([
    requete, supabase.from("stockage_documents").select("utilise_octets, max_octets").eq("organisation_id", c.organisation.id).maybeSingle(),
    lireLocations(c.organisation.id), supabase.from("lots").select("id, designation").eq("organisation_id", c.organisation.id).eq("est_demo", false).order("designation"),
  ]);
  const docs = (d ?? []) as Doc[];
  const utilise = Number(s?.utilise_octets ?? 0), max = Number(s?.max_octets ?? 0);
  const part = max > 0 ? Math.min(100, Math.round((utilise / max) * 100)) : 100;
  const gerer = peutGerer(c.role);
  const reelles = locations.filter((l) => !l.est_demo);
  const lieu = (x: Doc) => {
    const l = x.bail_id ? locations.find((y) => y.id === x.bail_id) : null;
    if (l) return { texte: `${nomLocataires(l)}, ${l.lot.designation}`, href: `/locations/${l.id}` };
    const lot = x.lot_id ? lots?.find((y) => y.id === x.lot_id) : null;
    return lot ? { texte: lot.designation as string, href: null } : null;
  };

  return (
    <div className="space-y-8">
      <header className="px-1">
        <h1 className="text-[44px]">Documents</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Bail, état des lieux, assurance, diagnostics, factures : rangés au même endroit, retrouvés en un clic. PDF légers seulement.</p>
      </header>

      <Carte>
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 className="text-xl">Votre espace</h2>
          <p className="chiffres text-[15px] text-zinc">{formaterTaille(utilise)} utilisés sur {formaterTaille(max)}</p>
        </div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-lave" role="img" aria-label={`${part} % de l'espace utilisé`}>
          <div className={`h-full rounded-full ${part >= 90 ? "bg-tampon" : "bg-email"}`} style={{ width: `${part}%` }} />
        </div>
        {part >= 90 && <p className="mt-2 text-[15px] text-tampon">Votre espace est presque plein. Supprimez un document, ou <Link href="/abonnement" className="font-semibold underline-offset-4 hover:underline">passez à l'offre supérieure</Link>.</p>}
      </Carte>

      {gerer && (
        <Partie titre="Déposer un document" id="ajouter">
          <Formulaire action={ajouterDocument} envoyer="Déposer le document" className="max-w-2xl">
            <p className="text-[15px] text-zinc">PDF uniquement, {formaterTaille(PDF_MAX_OCTETS)} au plus. Un document scanné trop lourd se compresse gratuitement dans votre lecteur de PDF (« Enregistrer sous » ou « Réduire la taille »).</p>
            <ChampFichier nom="fichier" libelle="Fichier PDF" accept="application/pdf,.pdf" maxOctets={PDF_MAX_OCTETS} className={classeSaisie} />
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-[15px] font-semibold">Type de document
                <select name="categorie" required defaultValue="" className={`${classeSaisie} mt-1 block`}>
                  <option value="" disabled>Choisir…</option>
                  {CATEGORIES.map((x) => <option key={x.code} value={x.code}>{x.libelle}</option>)}
                </select>
              </label>
              <label className="block text-[15px] font-semibold">Rattaché à
                <select name="rattachement" defaultValue={q.bail ? `bail:${q.bail}` : ""} className={`${classeSaisie} mt-1 block`}>
                  <option value="">Aucun (document général)</option>
                  {reelles.length > 0 && <optgroup label="Une location">{reelles.map((l) => <option key={l.id} value={`bail:${l.id}`}>{nomLocataires(l)}, {l.lot.designation}</option>)}</optgroup>}
                  {(lots ?? []).length > 0 && <optgroup label="Un logement">{(lots ?? []).map((l) => <option key={l.id as string} value={`lot:${l.id}`}>{l.designation as string}</option>)}</optgroup>}
                </select>
              </label>
            </div>
            <label className="flex items-start gap-3 text-[15px]"><input type="checkbox" name="partage" className="mt-1 h-5 w-5 accent-(--color-email)" /><span>Partager avec le locataire <span className="text-zinc">(il le télécharge dans son espace ; à utiliser pour le bail, l'état des lieux… et seulement pour un document lié à une location)</span></span></label>
          </Formulaire>
        </Partie>
      )}

      <Partie titre={`Vos documents${docs.length ? ` (${docs.length})` : ""}`} id="liste">
        <nav aria-label="Filtrer par type" className="mb-4 flex flex-wrap gap-2 text-[15px]">
          <Link href="/documents" aria-current={!filtre ? "page" : undefined} className={`rounded-full px-4 py-1.5 font-semibold ${!filtre ? "bg-email text-white" : "bg-lave text-zinc hover:text-encre"}`}>Tous</Link>
          {CATEGORIES.map((x) => <Link key={x.code} href={`/documents?categorie=${x.code}`} aria-current={filtre === x.code ? "page" : undefined} className={`rounded-full px-4 py-1.5 font-semibold ${filtre === x.code ? "bg-email text-white" : "bg-lave text-zinc hover:text-encre"}`}>{x.libelle}</Link>)}
        </nav>
        {docs.length === 0 ? <p className="text-zinc">{filtre ? "Aucun document de ce type." : "Aucun document pour l'instant."}</p> : (
          <ul className="divide-y divide-filet">
            {docs.map((x) => {
              const o = lieu(x);
              return (
                <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3.5 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="break-words font-semibold">{x.nom}</p>
                    <p className="text-sm text-zinc">
                      <Etat ton="neutre">{libelleCategorie(x.categorie)}</Etat>{" "}
                      {x.visible_locataire && <><Etat ton="ok">Partagé avec le locataire</Etat>{" "}</>}
                      {formaterTaille(x.taille_octets)}, déposé le {dateLongue(x.created_at.slice(0, 10))}
                      {o && <>, {o.href ? <Link href={o.href} className="underline-offset-4 hover:text-email hover:underline">{o.texte}</Link> : o.texte}</>}
                    </p>
                  </div>
                  <a href={`/documents/${x.id}/telecharger`} className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">Télécharger<span className="sr-only"> {x.nom}</span></a>
                  {gerer && x.bail_id && (
                    <form action={partagerDocument}><input type="hidden" name="document" value={x.id} /><input type="hidden" name="visible" value={x.visible_locataire ? "non" : "oui"} />
                      <button className="min-h-11 rounded-full px-3 text-[15px] font-semibold text-email hover:bg-email-pale">{x.visible_locataire ? "Retirer le partage" : "Partager avec le locataire"}<span className="sr-only"> {x.nom}</span></button></form>
                  )}
                  {gerer && (
                    <form action={supprimerDocument}><input type="hidden" name="document" value={x.id} />
                      <button className="min-h-11 rounded-full px-3 text-[15px] font-semibold text-tampon hover:bg-tampon-pale">Supprimer<span className="sr-only"> {x.nom}</span></button></form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Partie>
      <p className="px-1 text-sm text-zinc">Les documents restent dans votre compte : seuls vous et votre équipe y accèdent. Ils sont inclus dans l'espace de votre offre.</p>
    </div>
  );
}
