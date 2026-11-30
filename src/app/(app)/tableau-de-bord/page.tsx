import Link from "next/link";
import { Places, Registre } from "@/components/logements";
import { Carte, Etat, LienBouton, Partie } from "@/components/ui";
import { listeAFaire } from "@/lib/a-faire";
import { tachesAssurance } from "@/lib/assurance";
import { tachesPreavis } from "@/lib/preavis-a-faire";
import { FENETRE_BIENTOT_JOURS, joursAvant } from "@/lib/rappels";
import { RAPPEL_JOURS, joursRestants } from "@/lib/open-banking";
import { peutGerer } from "@/lib/droits";
import { joursEssaiRestants, offreConseillee } from "@/lib/offres";
import { lireEcheances, lireLocations, nomLocataires } from "@/lib/locations";
import { contexte } from "@/lib/session";
import { getSoldesLocations } from "@/lib/solde-location";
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

  // Loyers en retard, regroupés par location (hors données d'exemple).
  const locations = await lireLocations(c.organisation.id);
  // Le montant est le « en retard (échu) » du solde de la location : le même chiffre que la liste des locations et la fiche.
  const enRetard = (await lireEcheances(c.organisation.id)).filter((e) => e.en_retard);
  const soldes = await getSoldesLocations(supabase, c.organisation.id);
  const retards = locations.filter((l) => !l.est_demo).flatMap((l) => {
    const siennes = enRetard.filter((e) => e.bail_id === l.id);
    return siennes.length ? [{ bailId: l.id, locataire: nomLocataires(l), logement: l.lot.designation,
      resteCents: soldes.get(l.id)?.enRetardCents ?? siennes.reduce((s, e) => s + e.reste_cents, 0), echeances: siennes.length }] : [];
  });

  const { count: revisions } = await supabase.from("revisions_a_faire").select("*", { count: "exact", head: true }).eq("organisation_id", c.organisation.id);

  const { data: ouverts } = await supabase.from("departs").select("bail_id, date_limite").eq("organisation_id", c.organisation.id).eq("statut", "ouvert");
  const aujourdhui = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  const departs = (ouverts ?? []).map((d) => ({ bailId: d.bail_id as string, dateLimite: d.date_limite as string, enRetard: (d.date_limite as string) < aujourdhui,
    locataire: nomLocataires(locations.find((l) => l.id === d.bail_id) ?? { locataires: [] }) }));

  // Préavis reçus dont la fin n'est pas passée, pour une location encore active.
  const { data: preavisLus } = await supabase.from("preavis_recus").select("bail_id, fin_preavis").eq("organisation_id", c.organisation.id).gte("fin_preavis", aujourdhui);
  const preavis = tachesPreavis((preavisLus ?? []).flatMap((x) => {
    const l = locations.find((b) => b.id === x.bail_id);
    return l && l.statut === "actif" && !l.est_demo ? [{ bailId: l.id, locataire: nomLocataires(l), finPreavis: x.fin_preavis as string }] : [];
  }), aujourdhui);

  // Attestations d'assurance habitation manquantes ou arrivant à terme (vue : baux d'habitation en cours, selon les règles de la base).
  const { data: assurancesLues } = await supabase.from("assurances_a_suivre").select("bail_id, assurance_fin").eq("organisation_id", c.organisation.id).limit(20);
  const assurances = tachesAssurance((assurancesLues ?? []).flatMap((x) => {
    const l = locations.find((b) => b.id === x.bail_id);
    return l ? [{ bailId: l.id, locataire: nomLocataires(l), fin: (x.assurance_fin as string | null) ?? null }] : [];
  }), aujourdhui);

  const { count: aRapprocher } = await supabase.from("releves_lignes").select("id", { count: "exact", head: true }).eq("organisation_id", c.organisation.id).eq("statut", "a_traiter");

  const { data: autorisations } = await supabase.from("connexions_bancaires_visibles").select("banque, statut, valide_jusqu_au").eq("organisation_id", c.organisation.id).in("statut", ["active", "expiree"]);
  const banques = (autorisations ?? []).map((x) => ({ nom: x.banque as string, jours: x.statut === "expiree" ? 0 : joursRestants(x.valide_jusqu_au as string, new Date(aujourdhui + "T12:00:00Z")) }))
    .filter((x) => x.jours <= RAPPEL_JOURS);

  const { data: aPaiement } = await supabase.from("coordonnees_paiement_visibles").select("iban_fin").eq("organisation_id", c.organisation.id).maybeSingle();
  const paiementAConfigurer = !aPaiement && locations.some((l) => l.statut === "actif" && !l.est_demo);

  const bailleurAConfigurer = !(c.marque?.adresse || c.organisation.adresse) && locations.some((l) => l.statut === "actif" && !l.est_demo);

  const sept = new Date(Date.UTC(+aujourdhui.slice(0, 4), +aujourdhui.slice(5, 7) - 1, +aujourdhui.slice(8, 10) - 7)).toISOString();
  const { count: documentsRefuses } = await supabase.from("liaison_documents").select("id", { count: "exact", head: true }).eq("organisation_id", c.organisation.id).eq("statut", "refuse").gte("created_at", sept);

  const { data: rappelsLus } = await supabase.from("rappels").select("id, titre, echeance").eq("organisation_id", c.organisation.id).is("fait_le", null).lte("echeance", new Date(Date.UTC(+aujourdhui.slice(0, 4), +aujourdhui.slice(5, 7) - 1, +aujourdhui.slice(8, 10) + FENETRE_BIENTOT_JOURS)).toISOString().slice(0, 10)).order("echeance").limit(10);
  const rappels = ((rappelsLus ?? []) as { id: string; titre: string; echeance: string }[]).map((x) => ({ id: x.id, titre: x.titre, jours: joursAvant(x.echeance, aujourdhui) }));
  const { count: demandesLocataires } = await supabase.from("interventions").select("id", { count: "exact", head: true }).eq("organisation_id", c.organisation.id).eq("statut", "demande");
  const taches = listeAFaire({ rappels, demandesLocataires: demandesLocataires ?? 0, retards, departs, preavis, assurances, releves: aRapprocher ?? 0, banques, paiementAConfigurer, bailleurAConfigurer, documentsRefuses: documentsRefuses ?? 0, revisions: revisions ?? 0,
    lotsReels: lots.filter((l) => !l.est_demo).length, lotsExemple: lots.filter((l) => l.est_demo).length,
    quota: c.quota, joursEssai, peutGerer: peutGerer(c.role),
  });
  const conseil = c.plan.code === "gratuit" && offreConseillee(c.organisation.type, c.organisation.lots_annonces ?? 0, c.quota.maximum ?? undefined) === "plus";

  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-6 px-1">
        <div className="max-w-xl">
          <h1 className="text-[32px] sm:text-[44px]">Bonjour{c.prenom ? ` ${c.prenom}` : ""}.</h1>
          <p className="mt-2 text-lg text-zinc">
            {enGestion.length === 0 ? "Aucun logement en gestion pour l'instant."
              : `${pluriel(enGestion.length, "logement")} en gestion, dont ${loues} loué${loues > 1 ? "s" : ""}.`}
            {joursEssai !== null && joursEssai > 7 && ` Votre essai court encore ${joursEssai} jours.`}
          </p>
        </div>
        {c.quota.maximum === null ? (
          <p className="text-zinc">Offre {c.plan.nom}. Sans limite de logements.</p>
        ) : (
          <div className="flex items-center gap-4">
            <Places lots={lots} maximum={c.quota.maximum} />
            <p className="text-sm leading-snug text-zinc">Offre {c.plan.nom}<br />{c.quota.utilises} sur {c.quota.maximum} logements utilisés</p>
          </div>
        )}
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_1.15fr]">
        <Partie titre="À faire">
          {taches.length === 0 ? (
            <p className="text-zinc">Rien ne demande votre attention.</p>
          ) : (
            <ul className="divide-y divide-filet">
              {taches.map((t) => (
                <li key={t.code} className="py-4 first:pt-0 last:pb-0">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[17px] font-semibold">
                    {t.titre}
                    {t.ton !== "info" && <Etat ton={t.ton}>{t.etiquette ?? (t.ton === "bloquant" ? "Urgent" : "Bientôt")}</Etat>}
                  </p>
                  <p className="text-[15px] text-zinc">{t.detail}</p>
                  <LienBouton href={t.href} ton="contour" className="mt-3 min-h-10! px-5! text-[15px]!">{t.action}</LienBouton>
                </li>
              ))}
            </ul>
          )}
        </Partie>

        <Partie titre="Vos logements" action={lots.length > 0 ? <LienBouton href="/biens" ton="discret">Gérer les biens</LienBouton> : undefined}>
          {lots.length > 0 ? <Registre lots={lots} /> : <p className="text-zinc">Vos logements apparaîtront ici, avec leur statut.</p>}
        </Partie>
      </div>

      {conseil && (
        <Carte className="text-[15px] text-zinc">
          Vous nous avez dit louer {c.organisation.lots_annonces} logements. L'offre gratuite en comprend {c.quota.maximum} :
          commencez avec ceux-là, l'offre Plus accueillera les suivants quand vous le voudrez.{" "}
          <Link href="/abonnement" className="font-semibold text-email underline-offset-4 hover:underline">Comparer les offres</Link>
        </Carte>
      )}
    </div>
  );
}
