import Link from "next/link";
import { notFound } from "next/navigation";
import { Bouton, Carte, Champ, Etat, Partie, classeSaisie } from "@/components/ui";
import { correspondTout } from "@/lib/recherche";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Propriétaires" };

type Ligne = { id: string; civilite: string | null; prenom: string; nom: string; email: string | null; telephone: string | null; mandats: { id: string; numero: number }[] };

export default async function Proprietaires({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const c = await contexte();
  if (c.plan.edition !== "pro") notFound();
  const { q = "" } = await searchParams;
  const supabase = await supabaseServeur();
  const [{ data }, { data: lotsLus }] = await Promise.all([
    supabase.from("proprietaires").select("id, civilite, prenom, nom, email, telephone, mandats(id, numero)").eq("organisation_id", c.organisation.id).order("nom"),
    supabase.from("lots").select("designation, mandat_id").eq("organisation_id", c.organisation.id).eq("est_demo", false),
  ]);
  const tous = (data ?? []) as unknown as Ligne[];
  const lots = (lotsLus ?? []) as { designation: string; mandat_id: string | null }[];
  const lignes = tous.map((p) => ({ p, siens: lots.filter((x) => p.mandats.some((m) => m.id === x.mandat_id)) }));
  const trouves = lignes.filter(({ p, siens }) => correspondTout([p.civilite, p.prenom, p.nom, p.email, p.telephone, ...p.mandats.map((m) => `mandat ${m.numero} n ${m.numero}`), ...siens.map((s) => s.designation)], q));

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Propriétaires</h1>
        <p className="mt-2 text-lg text-zinc">{tous.length === 0 ? "Aucun propriétaire pour l'instant." : `${tous.length} propriétaire${tous.length > 1 ? "s" : ""} qui vous confient leurs logements.`}{" "}
          <Link href="/mandats#ajouter" className="font-semibold text-email underline-offset-4 hover:underline">Ajouter un propriétaire et son mandat</Link></p>
      </header>
      {tous.length > 0 && (
        <Partie titre="Vos propriétaires" nue>
          <form role="search" action="/proprietaires" className="mb-5 flex flex-wrap items-end gap-3">
            <Champ libelle="Rechercher un propriétaire" aide="Nom, e-mail, numéro de mandat ou logement.">
              <input name="q" type="search" defaultValue={q} autoComplete="off" className={classeSaisie} />
            </Champ>
            <Bouton type="submit">Rechercher</Bouton>
            {q && <Link href="/proprietaires" className="min-h-11 content-center px-2 font-semibold underline">Tout afficher</Link>}
          </form>
          {trouves.length === 0 ? <p className="px-1 text-zinc">Aucun propriétaire ne correspond à « {q} ».</p> : (
            <ul className="space-y-3">
              {trouves.map(({ p, siens }) => (
                <li key={p.id}>
                  <Link href={`/proprietaires/${p.id}`} className="block">
                    <Carte className="flex flex-wrap items-center justify-between gap-3 transition hover:shadow-md">
                      <div>
                        <p className="flex flex-wrap items-center gap-3 text-lg font-semibold">{[p.civilite, p.prenom, p.nom].filter(Boolean).join(" ")}{p.mandats.map((m) => <Etat key={m.id} ton="marque">Mandat n° {m.numero}</Etat>)}</p>
                        <p className="mt-1 text-[15px] text-zinc">{siens.length ? `${siens.length} logement${siens.length > 1 ? "s" : ""}` : "Aucun logement rattaché"}{p.email ? ` · ${p.email}` : ""}</p>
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
