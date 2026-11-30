import Link from "next/link";
import { ETATS } from "@/components/loyers";
import { Carte, LienBouton } from "@/components/ui";
import { euros } from "@/lib/argent";
import { aujourdhuiParis, moisAnnee } from "@/lib/dates";
import { lireLocations, lireLoyers, nomLocataires } from "@/lib/locations";
import { LIBELLE_A_VENIR, LIBELLE_EN_RETARD, soldeDepuisEcheances } from "@/lib/solde-location";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { EcheanceEtat } from "@/lib/types";

export const metadata = { title: "Loyers" };

const INITIALES = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

export default async function Loyers({ searchParams }: { searchParams: Promise<{ annee?: string }> }) {
  const c = await contexte();
  const anneeCourante = Number(aujourdhuiParis().slice(0, 4));
  const demandee = Number((await searchParams).annee);
  const annee = demandee >= 2000 && demandee <= anneeCourante + 1 ? demandee : anneeCourante;
  const locations = await lireLocations(c.organisation.id);
  const echeances = (await lireLoyers(c.organisation.id, `${annee}-01-01`)).filter((e) => e.periode_debut.startsWith(String(annee)));
  const parBail = new Map<string, Map<number, EcheanceEtat>>();
  for (const e of echeances) {
    if (!parBail.has(e.bail_id)) parBail.set(e.bail_id, new Map());
    parBail.get(e.bail_id)!.set(Number(e.periode_debut.slice(5, 7)), e);
  }
  const lignes = locations.filter((l) => parBail.has(l.id));
  const appele = echeances.reduce((s, e) => s + e.total_cents, 0);
  // « Reçus » = tout ce qui a été encaissé dans l'année (hors dépôt de garantie), même au-delà des loyers appelés : le trop-perçu est une avance, pas un oubli.
  const { data: encaisses } = await (await supabaseServeur()).from("paiements").select("montant_cents").eq("organisation_id", c.organisation.id).eq("objet", "loyer").eq("origine", "encaissement")
    .is("annule_le", null).gte("date_paiement", `${annee}-01-01`).lte("date_paiement", `${annee}-12-31`);
  const recu = (encaisses ?? []).reduce((s, p) => s + (p.montant_cents as number), 0);
  // Même définition que le solde des locations : « en retard (échu) » et « à venir (appelé, non échu) ».
  const { enRetardCents: retard, aVenirCents: aVenir } = soldeDepuisEcheances(echeances);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4 px-1">
        <div>
          <h1 className="text-[32px] sm:text-[44px]">Loyers {annee}</h1>
          <p className="chiffres mt-2 text-lg text-zinc">
            {echeances.length === 0 ? "Aucun loyer appelé cette année." : (
              <>{euros(recu)} reçus sur {euros(appele)} appelés.{" "}
                {retard > 0 ? <span className="font-semibold text-tampon">{LIBELLE_EN_RETARD} : {euros(retard)}.</span> : "Aucun retard."}{aVenir > 0 && <> {LIBELLE_A_VENIR} : {euros(aVenir)}.</>}</>
            )}
          </p>
        </div>
        <nav aria-label="Année" className="flex gap-2 text-[15px] font-semibold">
          <Link href={`/loyers?annee=${annee - 1}`} className="rounded-full bg-page px-4 py-2 text-email hover:bg-email-pale">{annee - 1}</Link>
          {annee < anneeCourante && <Link href={`/loyers?annee=${annee + 1}`} className="rounded-full bg-page px-4 py-2 text-email hover:bg-email-pale">{annee + 1}</Link>}
        </nav>
      </header>

      {lignes.length === 0 ? (
        <Carte>
          <p className="text-zinc">Les loyers de vos locations apparaîtront ici, mois par mois.</p>
          <LienBouton href="/locations#ajouter" className="mt-4">Ajouter une location</LienBouton>
        </Carte>
      ) : (
        <Carte className="relative overflow-x-auto">
          <table className="w-full min-w-[44rem] border-collapse">
            <caption className="sr-only">Suivi des loyers de {annee}, une ligne par location, une colonne par mois</caption>
            <thead>
              <tr>
                <th scope="col" className="pb-2 text-left text-sm font-medium text-zinc">Location</th>
                {INITIALES.map((m, i) => (
                  <th key={i} scope="col" className="pb-2 text-center text-xs font-semibold text-zinc"><abbr title={moisAnnee(`${annee}-${String(i + 1).padStart(2, "0")}-01`)} className="no-underline">{m}</abbr></th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.id} className="border-t border-filet">
                  <th scope="row" className="py-3 pr-3 text-left">
                    <Link href={`/locations/${l.id}`} className="block font-semibold underline-offset-4 hover:text-email hover:underline">{nomLocataires(l)}</Link>
                    <span className="text-sm font-normal text-zinc">{l.lot.designation}</span>
                  </th>
                  {INITIALES.map((_, i) => {
                    const e = parBail.get(l.id)?.get(i + 1);
                    const ton = e ? (e.statut === "partiel" && e.en_retard ? "bg-tampon" : ETATS[e.statut].point) : "";
                    return (
                      <td key={i} className="text-center">
                        {e ? (
                          <span title={`${moisAnnee(e.periode_debut)} : ${ETATS[e.statut].libelle.toLowerCase()}, ${euros(e.paye_cents)} sur ${euros(e.total_cents)}`}
                            className={`inline-block h-4 w-4 rounded-full ${ton}`}>
                            <span className="sr-only">{ETATS[e.statut].libelle}</span>
                          </span>
                        ) : <span className="inline-block h-4 w-4 rounded-full border border-dashed border-filet"><span className="sr-only">Pas de loyer</span></span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-1 border-t border-filet pt-4 text-sm text-zinc" aria-label="Légende">
            {Object.values(ETATS).map((e) => (
              <li key={e.libelle} className="flex items-center gap-2"><span className={`h-3 w-3 rounded-full ${e.point}`} aria-hidden="true" />{e.libelle}</li>
            ))}
          </ul>
        </Carte>
      )}
    </div>
  );
}
