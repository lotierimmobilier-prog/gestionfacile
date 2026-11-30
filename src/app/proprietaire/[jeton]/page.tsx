import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { adresseDe } from "@/components/logements";
import { Carte, Etat, Partie } from "@/components/ui";
import { euros } from "@/lib/argent";
import { taux, type BaseHonoraires } from "@/lib/crg";
import { dateLongue, periodeLisible } from "@/lib/dates";
import { couleurAcceptable, declinaisons } from "@/lib/marque";
import { NOM_PRODUIT } from "@/lib/produit";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Espace propriétaire", robots: { index: false, follow: false } };

type Logement = {
  designation: string; adresse: string | null; code_postal: string | null; ville: string | null; locataire: string | null; loyer_cents: number | null; charges_cents: number | null;
  dernier_loyer: { periode_debut: string; statut: string; reste_cents: number; en_retard: boolean } | null;
};
export type EspaceProprietaire = {
  agence: { nom: string; adresse: string | null; code_postal: string | null; ville: string | null; couleur: string | null; telephone: string | null; email: string | null };
  proprietaire: string;
  mandats: { numero: number; date_debut: string; date_fin: string | null; taux_honoraires: number; base_honoraires?: BaseHonoraires; logements: Logement[] }[];
  crg: { id: string; numero: number; mandat_numero: number; periode_debut: string; periode_fin: string; encaisse_cents: number; honoraires_ht_cents: number; tva_cents: number; depenses_cents: number; net_cents: number; reversement_cents: number }[];
};

// Espace du propriétaire (mandant) : ouvert par son lien personnel, sans compte ni mot de passe. Il ne voit que ses mandats, ses logements et ses comptes rendus.
export default async function EspaceDuProprietaire({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const { data } = await (await supabaseServeur()).rpc("espace_proprietaire", { p_jeton: jeton });
  const e = data as EspaceProprietaire | null;
  if (!e) notFound();
  const couleur = e.agence.couleur && couleurAcceptable(e.agence.couleur) ? declinaisons(e.agence.couleur) : null;
  const style = couleur ? ({ "--color-email": couleur.base, "--color-email-fonce": couleur.fonce, "--color-email-pale": couleur.pale, "--degrade-debut": couleur.fonce, "--bouton-fond": `linear-gradient(100deg, ${couleur.fonce}, ${couleur.base})`, "--bouton-texte": "#ffffff" } as CSSProperties) : undefined;
  const joli = (l: Logement) => [l.designation, adresseDe(l)].filter(Boolean).join(", ");

  return (
    <div style={style} className="min-h-screen bg-lave">
      <main className="mx-auto max-w-3xl space-y-8 px-5 py-10">
        <header className="px-1">
          <p className="text-[15px] font-semibold text-email">{e.agence.nom}</p>
          <h1 className="mt-2 text-4xl sm:text-[40px]">Bonjour {e.proprietaire}.</h1>
          <p className="mt-2 text-lg text-zinc">Vos logements en gestion, vos loyers et vos comptes rendus de gestion.</p>
        </header>

        {e.mandats.length === 0 ? <Carte><p className="text-zinc">Aucun mandat n'est encore ouvert à votre nom.</p></Carte> : e.mandats.map((m) => (
          <Partie key={m.numero} titre={`Mandat n° ${m.numero}`}>
            <p className="mb-4 text-[15px] text-zinc">Depuis le {dateLongue(m.date_debut)}{m.date_fin ? `, jusqu'au ${dateLongue(m.date_fin)}` : ""}. Honoraires : {taux(m.taux_honoraires)} % HT {m.base_honoraires === "hors_charges" ? "du loyer hors charges encaissé" : "des loyers et charges encaissés"}.</p>
            {m.logements.length === 0 ? <p className="text-zinc">Aucun logement n'est rattaché à ce mandat.</p> : (
              <ul className="divide-y divide-filet">
                {m.logements.map((l) => (
                  <li key={joli(l)} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                      <div className="min-w-0">
                        <h3 className="break-words font-semibold">{joli(l)}</h3>
                        <p className="text-sm text-zinc">
                          {l.locataire ? `Loué à ${l.locataire}` : "Pas de locataire en place"}
                          {l.loyer_cents !== null ? `, loyer ${euros(l.loyer_cents)}${l.charges_cents ? ` + ${euros(l.charges_cents)} de charges` : ""}` : ""}
                        </p>
                      </div>
                      {l.dernier_loyer && (
                        <Etat ton={l.dernier_loyer.statut === "paye" ? "ok" : l.dernier_loyer.en_retard ? "bloquant" : "alerte"}>
                          {l.dernier_loyer.statut === "paye" ? "Loyer payé" : l.dernier_loyer.en_retard ? "Loyer en retard" : "Loyer en attente"}
                        </Etat>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Partie>
        ))}

        <Partie titre="Vos comptes rendus de gestion" id="crg">
          {e.crg.length === 0 ? <p className="text-zinc">Votre premier compte rendu de gestion sera disponible ici dès qu'il sera établi.</p> : (
            <ul className="divide-y divide-filet">
              {e.crg.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1 basis-56">
                    <h3 className="font-semibold">{periodeLisible(c.periode_debut, c.periode_fin)}</h3>
                    <p className="chiffres text-sm text-zinc">Encaissé {euros(c.encaisse_cents)}, honoraires {euros(c.honoraires_ht_cents + c.tva_cents)} TTC, dépenses {euros(c.depenses_cents)}</p>
                  </div>
                  <span className="chiffres text-right"><span className="block text-sm text-zinc">{c.reversement_cents > 0 ? "Reversé" : "Net"}</span><strong>{euros(c.reversement_cents > 0 ? c.reversement_cents : c.net_cents)}</strong></span>
                  <a href={`/proprietaire/${jeton}/crg/${c.id}`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center rounded-full bg-email-pale px-4 text-[15px] font-semibold text-email hover:bg-email hover:text-white">
                    Télécharger<span className="sr-only"> le compte rendu n° {c.numero} (PDF)</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Partie>

        {(e.agence.telephone || e.agence.email) && <p className="px-1 text-[15px] text-zinc">Une question ? Contactez {e.agence.nom}{e.agence.telephone ? ` au ${e.agence.telephone}` : ""}{e.agence.email ? ` ou par e-mail à ${e.agence.email}` : ""}.</p>}
        <p className="px-1 text-sm text-zinc">Cet espace vous est personnel : ne transmettez pas son adresse. Géré avec {NOM_PRODUIT}.</p>
      </main>
    </div>
  );
}
