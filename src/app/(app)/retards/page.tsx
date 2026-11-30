import Link from "next/link";
import { Bouton, Carte, Champ, Partie, classeSaisie } from "@/components/ui";
import { euros } from "@/lib/argent";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { lireLocations } from "@/lib/locations";
import { CRITERES, SENS_PAR_DEFAUT, filtrerRetards, joursDeRetard, pluriel, totalRetards, trierRetards, type CritereTri, type SensTri } from "@/lib/retards";
import { lireRetards } from "@/lib/retards-lecture";
import { contexte } from "@/lib/session";

export const metadata = { title: "Loyers en retard" };

type Recherche = { tri?: string; sens?: string; proprietaire?: string; q?: string; min?: string };

const LIBELLE_TRI: Record<CritereTri, string> = { montant: "Montant dû", anciennete: "Ancienneté du retard", proprietaire: "Propriétaire" };

/** Lien de la page avec les réglages courants, modifiés par `changement` (une valeur vide retire le réglage). */
function lien(r: Recherche, changement: Partial<Record<keyof Recherche, string>>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...r, ...changement })) if (v) params.set(k, v);
  const texte = params.toString();
  return texte ? `/retards?${texte}` : "/retards";
}

export default async function Retards({ searchParams }: { searchParams: Promise<Recherche> }) {
  const recherche = await searchParams;
  const c = await contexte();
  const agence = c.plan.edition === "pro";
  const aujourdhui = aujourdhuiParis();

  const tri: CritereTri = (CRITERES as readonly string[]).includes(recherche.tri ?? "") ? (recherche.tri as CritereTri) : "montant";
  const sens: SensTri = recherche.sens === "asc" || recherche.sens === "desc" ? recherche.sens : SENS_PAR_DEFAUT[tri];
  const minCents = Math.round(Number((recherche.min ?? "").replace(",", ".")) * 100);

  const locations = await lireLocations(c.organisation.id);
  const tous = await lireRetards(c.organisation.id, locations, agence);
  const proprietaires = [...new Map(tous.flatMap((r) => (r.proprietaire ? [[r.proprietaire.id, r.proprietaire.nom] as const] : []))).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "fr"));
  const sansProprietaire = tous.some((r) => !r.proprietaire);
  const filtres = Boolean(recherche.q || recherche.proprietaire || minCents > 0);
  const liste = trierRetards(filtrerRetards(tous, { texte: recherche.q, proprietaire: recherche.proprietaire, minCents: minCents > 0 ? minCents : undefined }), tri, sens);
  const total = totalRetards(tous);
  const affiche = totalRetards(liste);
  const criteres = agence ? CRITERES : CRITERES.filter((k) => k !== "proprietaire");

  return (
    <div className="space-y-8">
      <header className="px-1">
        <p className="text-[15px] font-semibold text-email"><Link href="/tableau-de-bord" className="underline-offset-4 hover:underline">Tableau de bord</Link></p>
        <h1 className="mt-2 text-[32px] sm:text-[44px]">Loyers en retard</h1>
        <p className="chiffres mt-2 text-lg text-zinc">
          {tous.length === 0 ? "Aucun loyer en retard : tous vos locataires sont à jour."
            : `${pluriel(total.locataires, "locataire")} en retard, ${euros(total.resteCents)} à recevoir.`}
        </p>
      </header>

      {tous.length > 0 && (
        <Partie titre="La liste" nue>
          <form action="/retards" className="mb-5 flex flex-wrap items-end gap-3" role="search">
            <input type="hidden" name="tri" value={tri} /><input type="hidden" name="sens" value={sens} />
            <Champ libelle="Rechercher" aide="Nom du locataire, logement ou propriétaire.">
              <input name="q" type="search" defaultValue={recherche.q ?? ""} autoComplete="off" className={classeSaisie} />
            </Champ>
            {agence && proprietaires.length > 0 && (
              <Champ libelle="Propriétaire">
                <select name="proprietaire" defaultValue={recherche.proprietaire ?? ""} className={classeSaisie}>
                  <option value="">Tous les propriétaires</option>
                  {proprietaires.map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}
                  {sansProprietaire && <option value="aucun">Sans propriétaire</option>}
                </select>
              </Champ>
            )}
            <Champ libelle="Montant dû à partir de (€)">
              <input name="min" inputMode="decimal" placeholder="0" defaultValue={recherche.min ?? ""} className={classeSaisie} />
            </Champ>
            <Bouton type="submit">Filtrer</Bouton>
            {filtres && <Link href={lien({ tri: recherche.tri, sens: recherche.sens }, {})} className="min-h-11 content-center px-2 font-semibold underline">Tout afficher</Link>}
          </form>

          <nav aria-label="Trier la liste" className="mb-4 flex flex-wrap items-center gap-2 text-[15px]">
            <span className="text-zinc">Trier par</span>
            {criteres.map((k) => {
              const actif = k === tri;
              const suivant: SensTri = actif ? (sens === "asc" ? "desc" : "asc") : SENS_PAR_DEFAUT[k];
              return (
                <Link key={k} href={lien(recherche, { tri: k, sens: suivant })} aria-current={actif ? "true" : undefined}
                  className={`inline-flex min-h-10 items-center rounded-full px-4 font-semibold ${actif ? "bg-email text-white" : "bg-email-pale text-email hover:bg-[color-mix(in_srgb,var(--color-email)_18%,white)]"}`}>
                  {LIBELLE_TRI[k]}{actif ? (sens === "asc" ? " ↑" : " ↓") : ""}
                </Link>
              );
            })}
          </nav>

          {liste.length === 0 ? (
            <p className="text-zinc">Aucun retard ne correspond à ces critères.</p>
          ) : (
            <>
              {filtres && <p className="chiffres mb-3 text-[15px] text-zinc">{pluriel(affiche.locataires, "locataire")} affiché{affiche.locataires > 1 ? "s" : ""}, {euros(affiche.resteCents)}.</p>}
              <ul className="divide-y divide-filet">
                {liste.map((r) => {
                  const jours = joursDeRetard(r, aujourdhui);
                  return (
                    <li key={r.bailId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4 first:pt-0 last:pb-0">
                      <div className="min-w-0 flex-1 basis-56">
                        <h3 className="text-[17px] font-semibold leading-snug">
                          <Link href={`/locations/${r.bailId}`} className="underline-offset-4 hover:text-email hover:underline">{r.locataire}</Link>
                        </h3>
                        <p className="truncate text-[15px] text-zinc">
                          {r.logement}{r.proprietaire ? `, propriétaire ${r.proprietaire.nom}` : ""}
                        </p>
                        <p className="text-[15px] text-zinc">
                          {pluriel(r.echeances, "loyer")} impayé{r.echeances > 1 ? "s" : ""}, le plus ancien dû depuis le {dateLongue(r.depuis)}
                          {jours > 0 ? ` (${pluriel(jours, "jour")} de retard)` : ""}.
                        </p>
                      </div>
                      <p className="chiffres text-right text-[17px] font-semibold text-tampon">{euros(r.resteCents)}</p>
                      {peutGerer(c.role) && <Link href={`/locations/${r.bailId}#paiement`} className="min-h-10 content-center font-semibold text-email underline-offset-4 hover:underline">Enregistrer un paiement</Link>}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Partie>
      )}

      {tous.length === 0 && (
        <Carte><p className="text-zinc">Les loyers non réglés après leur échéance apparaissent ici, regroupés par locataire.</p></Carte>
      )}
    </div>
  );
}
