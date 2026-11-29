import Link from "next/link";
import { adresseDe } from "@/components/logements";
import { Bouton, Carte, Champ, Etat, Partie, classeSaisie } from "@/components/ui";
import { correspondTout } from "@/lib/recherche";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Locataires" };

type Ligne = {
  id: string; prenom: string; nom: string; email: string | null; telephone: string | null;
  bail_parties: { baux: { id: string; statut: string; lots: { designation: string; adresse: string | null; code_postal: string | null; ville: string | null } } | null }[];
};

export default async function Locataires({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const c = await contexte();
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("locataires").select("id, prenom, nom, email, telephone, bail_parties(baux(id, statut, lots(designation, adresse, code_postal, ville)))")
    .eq("organisation_id", c.organisation.id).eq("est_demo", false).order("nom");
  const tous = (data ?? []) as unknown as Ligne[];
  const lignes = tous.map((l) => {
    const baux = l.bail_parties.map((p) => p.baux).filter((b): b is NonNullable<typeof b> => Boolean(b));
    return { l, baux, actuel: baux.find((b) => b.statut === "actif") ?? null };
  });
  const trouves = lignes.filter(({ l, baux }) => correspondTout([l.prenom, l.nom, l.email, l.telephone, ...baux.map((b) => `${b.lots.designation} ${adresseDe(b.lots)}`)], q));

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Locataires</h1>
        <p className="mt-2 text-lg text-zinc">{tous.length === 0 ? "Aucun locataire pour l'instant : ils apparaissent ici dès votre première location." : `${tous.length} locataire${tous.length > 1 ? "s" : ""}, actuels et anciens.`}</p>
      </header>
      {tous.length > 0 && (
        <Partie titre="Vos locataires" nue>
          <form role="search" action="/locataires" className="mb-5 flex flex-wrap items-end gap-3">
            <Champ libelle="Rechercher un locataire" aide="Nom, e-mail, téléphone ou logement.">
              <input name="q" type="search" defaultValue={q} autoComplete="off" className={classeSaisie} />
            </Champ>
            <Bouton type="submit">Rechercher</Bouton>
            {q && <Link href="/locataires" className="min-h-11 content-center px-2 font-semibold underline">Tout afficher</Link>}
          </form>
          {trouves.length === 0 ? <p className="px-1 text-zinc">Aucun locataire ne correspond à « {q} ».</p> : (
            <ul className="space-y-3">
              {trouves.map(({ l, actuel }) => (
                <li key={l.id}>
                  <Link href={`/locataires/${l.id}`} className="block">
                    <Carte className="flex flex-wrap items-center justify-between gap-3 transition hover:shadow-md">
                      <div>
                        <p className="flex flex-wrap items-center gap-3 text-lg font-semibold">{[l.prenom, l.nom].filter(Boolean).join(" ")}{actuel ? <Etat ton="ok">Locataire actuel</Etat> : <Etat>Ancien locataire</Etat>}</p>
                        <p className="mt-1 text-[15px] text-zinc">{actuel ? (adresseDe(actuel.lots) || actuel.lots.designation) : "Aucune location en cours"}{l.email ? ` · ${l.email}` : ""}</p>
                      </div>
                      <span className="font-semibold text-email">Ouvrir la fiche →</span>
                    </Carte>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Partie>
      )}
    </div>
  );
}
