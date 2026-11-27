import { Places, Registre } from "@/components/logements";
import { Etat, LienBouton, Partie } from "@/components/ui";
import { listeAFaire } from "@/lib/a-faire";
import { peutGerer } from "@/lib/droits";
import { joursEssaiRestants, offreConseillee } from "@/lib/offres";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Lot } from "@/lib/types";

export const metadata = { title: "Tableau de bord" };

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

export default async function TableauDeBord() {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("lots").select("*").eq("organisation_id", c.organisation.id).order("created_at");
  const lots = (data ?? []) as Lot[];
  const enGestion = lots.filter((l) => l.statut === "vacant" || l.statut === "loue");
  const loues = enGestion.filter((l) => l.statut === "loue").length;
  const joursEssai = joursEssaiRestants(c.abonnement, new Date());

  const taches = listeAFaire({
    lotsReels: lots.filter((l) => !l.est_demo).length, lotsExemple: lots.filter((l) => l.est_demo).length,
    quota: c.quota, joursEssai, peutGerer: peutGerer(c.role),
  });
  const conseil = c.plan.code === "gratuit" && offreConseillee(c.organisation.type, c.organisation.lots_annonces ?? 0) === "plus";

  return (
    <div className="space-y-12">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-xl">
          <h1 className="text-5xl">Bonjour{c.prenom ? ` ${c.prenom}` : ""}.</h1>
          <p className="mt-3 text-lg">
            {enGestion.length === 0 ? "Aucun logement en gestion pour l'instant."
              : `${pluriel(enGestion.length, "logement")} en gestion, dont ${loues} loué${loues > 1 ? "s" : ""}.`}
            {joursEssai !== null && joursEssai > 7 && ` Votre essai court encore ${joursEssai} jours.`}
          </p>
        </div>
        {c.quota.maximum === null ? (
          <p className="text-zinc">Offre {c.plan.nom}. Sans limite de logements.</p>
        ) : (
          <div>
            <Places lots={lots} maximum={c.quota.maximum} />
            <p className="mt-2 text-sm text-zinc">Offre {c.plan.nom} : {c.quota.utilises} sur {c.quota.maximum} logements utilisés.</p>
          </div>
        )}
      </header>

      <Partie titre="À faire">
        {taches.length === 0 ? (
          <p className="py-4 text-zinc">Rien ne demande votre attention.</p>
        ) : (
          <ul>
            {taches.map((t) => (
              <li key={t.code} className="flex flex-col gap-3 border-b border-filet py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
                <div>
                  <p className="flex flex-wrap items-center gap-x-3 text-[17px] font-semibold">
                    {t.titre}
                    {t.ton !== "info" && <Etat ton={t.ton}>{t.ton === "bloquant" ? "Urgent" : "Bientôt"}</Etat>}
                  </p>
                  <p className="text-[15px] text-zinc">{t.detail}</p>
                </div>
                <LienBouton href={t.href} ton="contour" className="shrink-0">{t.action}</LienBouton>
              </li>
            ))}
          </ul>
        )}
      </Partie>

      {lots.length > 0 && (
        <Partie titre="Vos logements" action={<LienBouton href="/biens" ton="discret">Gérer les biens</LienBouton>}>
          <Registre lots={lots} />
        </Partie>
      )}

      {conseil && (
        <p className="max-w-2xl text-[15px] text-zinc">
          Vous nous avez dit louer {c.organisation.lots_annonces} logements. L'offre gratuite en comprend {c.quota.maximum} :
          commencez avec ceux-là, l'offre Plus accueillera les suivants quand vous le voudrez.{" "}
          <LienBouton href="/abonnement" ton="discret">Comparer les offres</LienBouton>
        </p>
      )}
    </div>
  );
}
