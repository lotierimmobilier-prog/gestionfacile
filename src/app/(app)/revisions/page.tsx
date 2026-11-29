import Link from "next/link";
import { Formulaire } from "@/components/formulaires";
import { CalculRevision } from "@/components/revision";
import { Carte, Etat, Partie } from "@/components/ui";
import { appliquerRevision, appliquerToutesLesRevisions } from "@/lib/actions-locations";
import { dateLongue } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { lireLocations, nomLocataires } from "@/lib/locations";
import type { Simulation } from "@/lib/revision";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Révisions de loyer" };

export default async function Revisions() {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const [{ data }, locations] = await Promise.all([
    supabase.from("revisions_a_faire").select("bail_id").eq("organisation_id", c.organisation.id).order("prochaine_revision"),
    lireLocations(c.organisation.id),
  ]);
  const lignes = await Promise.all((data ?? []).map(async ({ bail_id }) => {
    const { data: s } = await supabase.rpc("simuler_revision", { p_bail: bail_id, p_trimestre: null });
    return { location: locations.find((l) => l.id === bail_id)!, s: s as Simulation };
  }));
  const possibles = lignes.filter((l) => l.s?.possible).length;
  const gerer = peutGerer(c.role);

  return (
    <div className="space-y-8">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Révisions de loyer</h1>
        <p className="mt-2 text-lg text-zinc">
          {lignes.length === 0 ? "Aucune révision à faire pour l'instant. Chaque bail y revient à sa date anniversaire."
            : `${lignes.length} bail${lignes.length > 1 ? "ux arrivés" : " arrivé"} à sa date de révision, dont ${possibles} prêt${possibles > 1 ? "s" : ""} à appliquer.`}
        </p>
      </header>

      {gerer && possibles > 1 && (
        <Carte>
          <p className="text-[15px] text-zinc">Les révisions prêtes peuvent s'appliquer en une fois. Celles qui demandent une précision, ou qu'un gel bloque, restent à traiter une à une.</p>
          <Formulaire action={appliquerToutesLesRevisions} envoyer={`Appliquer les ${possibles} révisions prêtes`} className="mt-4"><input type="hidden" name="tout" value="1" /></Formulaire>
        </Carte>
      )}

      {lignes.length > 0 && (
        <Partie titre="À réviser" nue>
          <ul className="space-y-4">
            {lignes.map(({ location, s }) => (
              <li key={location.id}>
                <Carte className="grid gap-x-10 gap-y-4 lg:grid-cols-[1fr_1.1fr]">
                  <div>
                    <h3 className="text-xl font-semibold">
                      <Link href={`/locations/${location.id}`} className="underline-offset-4 hover:text-email hover:underline">{nomLocataires(location)}</Link>
                    </h3>
                    <p className="text-[15px] text-zinc">{location.lot.designation}. Révision possible depuis le {dateLongue(s.date_revision ?? location.prochaine_revision!)}.</p>
                    <p className="mt-3">
                      {s.possible ? <Etat ton="ok">Prête</Etat> : s.code === "gel_dpe" ? <Etat ton="alerte">Loyer gelé (DPE F ou G)</Etat> : <Etat>À préciser</Etat>}
                    </p>
                  </div>
                  <div className="space-y-4">
                    {s.possible ? (
                      <>
                        <CalculRevision s={s} />
                        {gerer && (
                          <Formulaire action={appliquerRevision} envoyer="Appliquer cette révision">
                            <input type="hidden" name="bail" value={location.id} /><input type="hidden" name="trimestre" value={s.trimestre} />
                          </Formulaire>
                        )}
                      </>
                    ) : (
                      <p className="text-[15px] text-zinc">
                        {s.message}{" "}
                        <Link href={`/locations/${location.id}#revision`} className="font-semibold text-email underline-offset-4 hover:underline">Ouvrir la location</Link>
                      </p>
                    )}
                  </div>
                </Carte>
              </li>
            ))}
          </ul>
        </Partie>
      )}
    </div>
  );
}
