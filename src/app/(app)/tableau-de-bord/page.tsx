import { Carte, LienBouton, Pastille } from "@/components/ui";
import { listeAFaire } from "@/lib/a-faire";
import { peutGerer } from "@/lib/droits";
import { etatQuota, joursEssaiRestants, offreConseillee } from "@/lib/offres";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Lot } from "@/lib/types";

export const metadata = { title: "Tableau de bord" };

export default async function TableauDeBord() {
  const c = await contexte();
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("lots").select("id, statut, est_demo").eq("organisation_id", c.organisation.id);
  const lots = (data ?? []) as Pick<Lot, "id" | "statut" | "est_demo">[];
  const enGestion = lots.filter((l) => l.statut === "vacant" || l.statut === "loue");
  const loues = enGestion.filter((l) => l.statut === "loue").length;
  const joursEssai = joursEssaiRestants(c.abonnement, new Date());
  const quota = etatQuota(c.quota);

  const taches = listeAFaire({
    lotsReels: lots.filter((l) => !l.est_demo).length, lotsExemple: lots.filter((l) => l.est_demo).length,
    quota: c.quota, joursEssai, peutGerer: peutGerer(c.role),
  });
  const conseil = c.plan.code === "gratuit" && offreConseillee(c.organisation.type, c.organisation.lots_annonces ?? 0) === "plus";

  const chiffres = [
    { libelle: "Logements en gestion", valeur: String(enGestion.length) },
    { libelle: "Loués", valeur: String(loues) },
    { libelle: "Taux d'occupation", valeur: enGestion.length ? `${Math.round((loues / enGestion.length) * 100)} %` : "—" },
    { libelle: "Lots de votre offre", valeur: quota.illimite ? "Sans limite" : `${c.quota.utilises} sur ${c.quota.maximum}` },
  ];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Bonjour{c.prenom ? ` ${c.prenom}` : ""}</h1>
        <p className="mt-1 text-discret">
          {taches.length ? "Voici ce qui demande votre attention." : "Tout est à jour. Rien ne demande votre attention."}
          {joursEssai !== null && joursEssai > 7 && ` Votre essai court encore ${joursEssai} jours.`}
        </p>
      </header>

      <Carte aria-labelledby="a-faire">
        <h2 id="a-faire" className="text-lg font-semibold">À faire</h2>
        {taches.length === 0 ? (
          <p className="mt-2 text-sm text-discret">Aucune action en attente.</p>
        ) : (
          <ul className="mt-3 divide-y divide-trait">
            {taches.map((t) => (
              <li key={t.code} className="flex flex-col gap-3 py-4 first:pt-1 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="flex items-center gap-2 font-medium">
                    {t.ton !== "info" && <Pastille ton={t.ton}>{t.ton === "bloquant" ? "Urgent" : "Bientôt"}</Pastille>}
                    {t.titre}
                  </p>
                  <p className="mt-0.5 text-sm text-discret">{t.detail}</p>
                </div>
                <LienBouton href={t.href} ton="contour" className="shrink-0">{t.action}</LienBouton>
              </li>
            ))}
          </ul>
        )}
      </Carte>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {chiffres.map((k) => (
          <div key={k.libelle} className="rounded-2xl border border-trait bg-surface p-4">
            <dt className="text-sm text-discret">{k.libelle}</dt>
            <dd className="mt-1 font-[family-name:var(--font-titre)] text-2xl font-bold">{k.valeur}</dd>
          </div>
        ))}
      </dl>

      {conseil && (
        <Carte className="border-or/60">
          <h2 className="text-lg font-semibold">Vous louez {c.organisation.lots_annonces} logements</h2>
          <p className="mt-1 text-sm text-discret">
            L'offre gratuite en comprend {c.quota.maximum}. Commencez avec ceux-là ; l'offre Plus accueillera les suivants quand vous le voudrez.
          </p>
          <LienBouton href="/abonnement" ton="discret" className="mt-2 px-0">Comparer les offres</LienBouton>
        </Carte>
      )}
    </div>
  );
}
