import Link from "next/link";
import { notFound } from "next/navigation";
import { Formulaire } from "@/components/formulaires";
import { adresseDe } from "@/components/logements";
import { Carte, Champ, Etat, Partie, classeSaisie } from "@/components/ui";
import { modifierLocataire } from "@/lib/actions-locations";
import { euros } from "@/lib/argent";
import { dateLongue } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { contexte } from "@/lib/session";
import { LIBELLE_A_VENIR, LIBELLE_EN_RETARD, getSoldesLocations, soldeNul } from "@/lib/solde-location";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Fiche du locataire" };

type Fiche = {
  id: string; civilite: string | null; prenom: string; nom: string; email: string | null; telephone: string | null;
  bail_parties: { baux: { id: string; statut: string; date_debut: string; date_fin: string | null; loyer_cents: number; charges_cents: number; lots: { designation: string; adresse: string | null; code_postal: string | null; ville: string | null } } | null }[];
};

export default async function FicheLocataire({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await contexte();
  const supabase = await supabaseServeur();
  const { data } = await supabase.from("locataires").select("id, civilite, prenom, nom, email, telephone, bail_parties(baux(id, statut, date_debut, date_fin, loyer_cents, charges_cents, lots(designation, adresse, code_postal, ville)))")
    .eq("organisation_id", c.organisation.id).eq("id", id).maybeSingle();
  if (!data) notFound();
  const l = data as unknown as Fiche;
  const baux = l.bail_parties.map((p) => p.baux).filter((b): b is NonNullable<typeof b> => Boolean(b)).sort((a, b) => b.date_debut.localeCompare(a.date_debut));
  const solde = await getSoldesLocations(supabase, c.organisation.id);
  const gerer = peutGerer(c.role);
  return (
    <div className="space-y-8">
      <header className="px-1">
        <Link href="/locataires" className="font-semibold underline">← Tous les locataires</Link>
        <h1 className="mt-3 text-[32px] sm:text-[44px]">{[l.prenom, l.nom].filter(Boolean).join(" ")}</h1>
      </header>
      <Partie titre="Coordonnées">
        <Formulaire action={modifierLocataire} envoyer="Enregistrer le locataire" className="max-w-2xl">
          <fieldset disabled={!gerer} className="space-y-4">
            <input type="hidden" name="locataire" value={l.id} /><input type="hidden" name="civilite" value={l.civilite ?? ""} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Prénom"><input name="prenom" defaultValue={l.prenom} className={classeSaisie} /></Champ>
              <Champ libelle="Nom"><input name="nom" required defaultValue={l.nom} className={classeSaisie} /></Champ>
              <Champ libelle="E-mail"><input name="email" type="email" defaultValue={l.email ?? ""} className={classeSaisie} /></Champ>
              <Champ libelle="Téléphone"><input name="telephone" type="tel" defaultValue={l.telephone ?? ""} className={classeSaisie} /></Champ>
            </div>
          </fieldset>
        </Formulaire>
      </Partie>
      <Partie titre="Locations">
        {baux.length === 0 ? <Carte><p className="text-zinc">Ce locataire n'a aucune location.</p></Carte> : (
          <ul className="space-y-3">
            {baux.map((b) => {
              const s = solde.get(b.id) ?? soldeNul(b.id);
              return (
                <li key={b.id}>
                  <Link href={`/locations/${b.id}`} className="block">
                    <Carte className="flex flex-wrap items-center justify-between gap-3 transition hover:shadow-md">
                      <div>
                        <p className="flex flex-wrap items-center gap-3 font-semibold">{adresseDe(b.lots) || b.lots.designation}{b.statut === "actif" ? <Etat ton="ok">En cours</Etat> : <Etat>Terminée</Etat>}</p>
                        <p className="chiffres mt-1 text-[15px] text-zinc">Depuis le {dateLongue(b.date_debut)}{b.date_fin ? `, jusqu'au ${dateLongue(b.date_fin)}` : ""} · {euros(b.loyer_cents + b.charges_cents)} par mois{s.enRetardCents > 0 ? ` · ${LIBELLE_EN_RETARD} : ${euros(s.enRetardCents)}` : ""}{s.aVenirCents > 0 ? ` · ${LIBELLE_A_VENIR} : ${euros(s.aVenirCents)}` : ""}</p>
                      </div>
                      <span className="font-semibold text-email">Ouvrir la location →</span>
                    </Carte>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Partie>
    </div>
  );
}
