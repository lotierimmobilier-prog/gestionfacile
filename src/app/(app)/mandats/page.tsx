import { notFound } from "next/navigation";
import Link from "next/link";
import { Formulaire } from "@/components/formulaires";
import { nomProprietaire, type LotCourt, type Mandat } from "@/components/mandats/fiche-mandat";
import { ChoixOptionsMandat } from "@/components/mandats/options-mandat";
import { Bouton, Carte, Champ, Etat, Partie, classeSaisie } from "@/components/ui";
import { creerMandat } from "@/lib/actions-pro";
import { libelleBase, taux } from "@/lib/crg";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Mandats" };

const sansAccent = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Un numéro (« 12 », « n° 12 ») cherche le mandat ; un texte cherche dans le nom, le prénom, l'e-mail du propriétaire et ses logements. */
function correspond(x: Mandat, lots: LotCourt[], q: string) {
  const t = sansAccent(q.trim().replace(/^(mandat\s*)?n°?\s*/i, ""));
  if (!t) return true;
  if (/^\d+$/.test(t)) return String(x.numero) === t || String(x.numero).startsWith(t);
  const foin = sansAccent([x.proprietaires.prenom, x.proprietaires.nom, x.proprietaires.email ?? "", ...lots.map((l) => l.designation)].join(" "));
  return t.split(/\s+/).every((mot) => foin.includes(mot));
}

export default async function Mandats({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const c = await contexte();
  if (c.plan.edition !== "pro") notFound();
  const supabase = await supabaseServeur();
  const [{ data: m }, { data: l }] = await Promise.all([
    supabase.from("mandats").select("id, numero, date_debut, taux_honoraires, base_honoraires, depot_garantie_detenteur, proprietaires(id, civilite, prenom, nom, email, iban_fin)").eq("organisation_id", c.organisation.id).order("numero"),
    supabase.from("lots").select("id, designation, mandat_id, est_demo").eq("organisation_id", c.organisation.id).order("created_at"),
  ]);
  const mandats = (m ?? []) as unknown as Mandat[];
  const lots = ((l ?? []) as LotCourt[]).filter((x) => !x.est_demo);
  const trouves = mandats.filter((x) => correspond(x, lots.filter((lot) => lot.mandat_id === x.id), q));
  const gerer = peutGerer(c.role);

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Mandats</h1>
        <p className="mt-2 text-lg text-zinc">
          {mandats.length === 0 ? "Aucun mandat de gestion pour l'instant." : `${mandats.length} mandat${mandats.length > 1 ? "s" : ""} au registre.`}
        </p>
      </header>

      {mandats.length > 0 && (
        <Partie titre="Registre des mandats" nue>
          <form role="search" action="/mandats" className="mb-5 flex flex-wrap items-end gap-3">
            <Champ libelle="Rechercher un mandat" aide="Numéro de mandat, nom du propriétaire, e-mail ou logement.">
              <input name="q" type="search" defaultValue={q} placeholder="Ex. 12 ou Dupont" autoComplete="off" className={classeSaisie} />
            </Champ>
            <Bouton type="submit">Rechercher</Bouton>
            {q && <Link href="/mandats" className="min-h-11 content-center px-2 font-semibold underline">Tout afficher</Link>}
          </form>
          {trouves.length === 0 ? (
            <p className="px-1 text-zinc">Aucun mandat ne correspond à « {q} ».</p>
          ) : (
            <ul className="space-y-3">
              {trouves.map((x) => {
                const siens = lots.filter((lot) => lot.mandat_id === x.id);
                return (
                  <li key={x.id}>
                    <Link href={`/mandats/${x.id}`} className="block">
                      <Carte className="flex flex-wrap items-center justify-between gap-3 transition hover:shadow-md">
                        <div>
                          <p className="flex flex-wrap items-center gap-3 text-lg font-semibold">{nomProprietaire(x.proprietaires)}<Etat ton="marque">Mandat n° {x.numero}</Etat></p>
                          <p className="mt-1 text-[15px] text-zinc">
                            Depuis le {dateLongue(x.date_debut)} · {taux(x.taux_honoraires)} % HT, {libelleBase(x.base_honoraires)} · {siens.length ? `${siens.length} logement${siens.length > 1 ? "s" : ""}` : "aucun logement rattaché"}
                          </p>
                        </div>
                        <span className="font-semibold text-email">Ouvrir la fiche →</span>
                      </Carte>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Partie>
      )}

      {gerer && (
        <Partie titre="Ajouter un mandat" id="ajouter">
          <Formulaire action={creerMandat} envoyer="Inscrire le mandat au registre" className="max-w-2xl">
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Prénom du propriétaire"><input name="prenom" className={classeSaisie} /></Champ>
              <Champ libelle="Nom ou raison sociale"><input name="nom" required className={classeSaisie} /></Champ>
            </div>
            <Champ libelle="Adresse e-mail du propriétaire" aide="Elle servira à lui envoyer ses comptes rendus de gestion."><input name="email" type="email" className={classeSaisie} /></Champ>
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Prise d'effet du mandat"><input name="date_debut" type="date" required defaultValue={aujourdhuiParis()} className={classeSaisie} /></Champ>
              <Champ libelle="Honoraires de gestion (% HT)" aide="Pourcentage hors taxes, appliqué à la base choisie ci-dessous. La TVA à 20 % s'ajoute.">
                <input name="taux" inputMode="decimal" required placeholder="7" className={classeSaisie} />
              </Champ>
            </div>
            <ChoixOptionsMandat />
          </Formulaire>
        </Partie>
      )}
    </div>
  );
}
