import Link from "next/link";
import { Carte, LienBouton } from "@/components/ui";
import { euros } from "@/lib/argent";
import { aujourdhuiParis, dateLongue } from "@/lib/dates";
import type { Depart } from "@/lib/depart";
import { lireLocations, nomLocataires } from "@/lib/locations";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Départs" };

export default async function Departs() {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const [{ data }, locations] = await Promise.all([
    supabase.from("departs").select("*").eq("organisation_id", c.organisation.id).order("date_limite"),
    lireLocations(c.organisation.id),
  ]);
  const departs = (data ?? []) as Depart[];
  const aujourdhui = aujourdhuiParis();
  const colonnes = [
    { titre: "Restitution en retard", vide: "Aucun dépôt en retard.", items: departs.filter((d) => d.statut === "ouvert" && d.date_limite < aujourdhui) },
    { titre: "En cours", vide: "Aucun départ en cours.", items: departs.filter((d) => d.statut === "ouvert" && d.date_limite >= aujourdhui) },
    { titre: "Clôturés", vide: "Aucun départ clôturé.", items: departs.filter((d) => d.statut === "cloture") },
  ];

  return (
    <div className="space-y-8">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Départs</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Chaque départ suit le même chemin : remise des clés, retenues, décompte, restitution du dépôt de garantie dans le délai légal.</p>
      </header>
      {departs.length === 0 ? (
        <Carte>
          <p className="text-zinc">Aucun départ pour l'instant. Un départ s'ouvre depuis la fiche de la location, quand le locataire rend les clés.</p>
          <LienBouton href="/locations" ton="contour" className="mt-4">Voir les locations</LienBouton>
        </Carte>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {colonnes.map((col) => (
            <section key={col.titre} aria-labelledby={`col-${col.titre}`}>
              <h2 id={`col-${col.titre}`} className="mb-3 flex items-baseline gap-2 px-1 text-xl">{col.titre}<span className="chiffres text-base font-medium text-zinc">{col.items.length}</span></h2>
              <ul className="space-y-3">
                {col.items.length === 0 && <li className="rounded-(--radius-carte) border-2 border-dashed border-filet px-5 py-6 text-[15px] text-zinc">{col.vide}</li>}
                {col.items.map((d) => {
                  const l = locations.find((x) => x.id === d.bail_id);
                  return (
                    <li key={d.id}>
                      <Carte className="p-5!">
                        <h3 className="font-semibold"><Link href={`/locations/${d.bail_id}#depart`} className="underline-offset-4 hover:text-email hover:underline">{l ? nomLocataires(l) : "Locataire"}</Link></h3>
                        <p className="text-sm text-zinc">{l?.lot.designation}</p>
                        <p className="chiffres mt-2 text-[15px]">
                          {d.statut === "cloture" ? `Clôturé le ${dateLongue(d.restitue_le!)}, ${euros(d.restitution_cents ?? 0)} restitués.`
                            : `Clés rendues le ${dateLongue(d.date_sortie)}. Dépôt à rendre avant le ${dateLongue(d.date_limite)}.`}
                        </p>
                      </Carte>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
