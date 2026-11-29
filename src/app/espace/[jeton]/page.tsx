import { notFound } from "next/navigation";
import { adresseDe } from "@/components/logements";
import { EtatEcheance } from "@/components/loyers";
import { Carte, Partie } from "@/components/ui";
import { euros } from "@/lib/argent";
import { dechiffrer } from "@/lib/chiffrement";
import { formaterIban } from "@/lib/courriel";
import { formaterTaille, libelleCategorie } from "@/lib/depot-pdf";
import { dateLongue, periodeLisible } from "@/lib/dates";
import { declinaisons, couleurAcceptable } from "@/lib/marque";
import { NOM_PRODUIT } from "@/lib/produit";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { EcheanceEtat } from "@/lib/types";
import type { CSSProperties } from "react";

export const metadata = { title: "Espace locataire", robots: { index: false, follow: false } };

export type Espace = {
  bailleur: { nom: string; adresse: string | null; code_postal: string | null; ville: string | null; couleur: string | null };
  paiement: { titulaire: string; iban_chiffre: string } | null;
  documents: { id: string; nom: string; categorie: string; taille_octets: number }[];
  locataire: string; logement: { designation: string; adresse: string | null; code_postal: string | null; ville: string | null };
  loyer_cents: number; charges_cents: number; mode_charges: "provision" | "forfait"; solde_cents: number; echeances: EcheanceEtat[];
};

// Espace du locataire : ouvert par son lien personnel, sans compte ni mot de passe.
export default async function EspaceLocataire({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const supabase = await supabaseServeur();
  const { data } = await supabase.rpc("espace_locataire", { p_jeton: jeton });
  const e = data as Espace | null;
  if (!e) notFound();
  const couleur = e.bailleur.couleur && couleurAcceptable(e.bailleur.couleur) ? declinaisons(e.bailleur.couleur) : null;
  const style = couleur ? ({ "--color-email": couleur.base, "--color-email-fonce": couleur.fonce, "--color-email-pale": couleur.pale, "--degrade-debut": couleur.fonce } as CSSProperties) : undefined;
  const loyers = e.echeances.filter((x) => x.nature !== "remboursement");
  // Le compte où payer est déchiffré ici, sur le serveur : le navigateur ne reçoit que le texte à afficher.
  let iban: string | null = null;
  if (e.paiement) { try { iban = formaterIban(dechiffrer(e.paiement.iban_chiffre)); } catch { iban = null; } }
  const prochaine = [...e.echeances].filter((x) => x.nature === "loyer" && x.reste_cents > 100).sort((a, b) => a.periode_debut.localeCompare(b.periode_debut))[0];

  return (
    <div style={style} className="min-h-screen bg-lave">
      <main className="mx-auto max-w-3xl space-y-8 px-5 py-10">
        <header className="px-1">
          <p className="text-[15px] font-semibold text-email">{e.bailleur.nom}</p>
          <h1 className="mt-2 text-[40px]">Bonjour {e.locataire}.</h1>
          <p className="mt-2 text-lg text-zinc">{[e.logement.designation, adresseDe(e.logement)].filter(Boolean).join(", ")}</p>
        </header>

        <Carte>
          <p className="text-lg">
            {e.solde_cents > 0 ? <><span className="font-semibold text-tampon">{euros(e.solde_cents)} à régler.</span> Contactez votre bailleur en cas de difficulté.</>
              : <span className="font-semibold text-acquit">Vos loyers sont à jour.</span>}
          </p>
          <p className="chiffres mt-1 text-[15px] text-zinc">
            Loyer mensuel : {euros(e.loyer_cents)}{e.charges_cents > 0 && ` + ${euros(e.charges_cents)} de ${e.mode_charges === "forfait" ? "forfait de charges" : "provision pour charges"}`}.
          </p>
        </Carte>

        {iban && e.paiement && (
          <Partie titre="Pour payer votre loyer" id="payer">
            <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
              <div><dt className="text-sm text-zinc">Virement à l'ordre de</dt><dd className="font-semibold">{e.paiement.titulaire}</dd></div>
              <div><dt className="text-sm text-zinc">IBAN</dt><dd className="chiffres break-all font-semibold">{iban}</dd></div>
              <div className="sm:col-span-2"><dt className="text-sm text-zinc">Référence à indiquer</dt><dd className="font-semibold">Loyer {prochaine ? periodeLisible(prochaine.periode_debut, prochaine.periode_fin) : "du mois"}, {e.locataire}</dd></div>
            </dl>
            <p className="mt-3 text-sm text-zinc">Vérifiez toujours ces coordonnées auprès de votre bailleur avant un premier virement.</p>
          </Partie>
        )}

        {(e.documents ?? []).length > 0 && (
          <Partie titre="Vos documents" id="documents">
            <ul className="divide-y divide-filet">
              {e.documents.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                  <p className="min-w-0 flex-1 basis-48 break-words"><span className="font-semibold">{d.nom}</span><br /><span className="text-sm text-zinc">{libelleCategorie(d.categorie)}, {formaterTaille(d.taille_octets)}</span></p>
                  <a href={`/espace/${jeton}/documents/${d.id}`} className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">Télécharger<span className="sr-only"> {d.nom}</span></a>
                </li>
              ))}
            </ul>
          </Partie>
        )}

        <Partie titre="Vos loyers et quittances">
          <ul className="divide-y divide-filet">
            {loyers.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3.5 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 basis-40">
                  <h3 className="font-semibold first-letter:uppercase">{x.nature === "regularisation" ? "Régularisation des charges" : periodeLisible(x.periode_debut, x.periode_fin)}</h3>
                  <p className="chiffres text-sm text-zinc">{euros(x.total_cents)}, dû le {dateLongue(x.date_echeance)}</p>
                </div>
                <EtatEcheance statut={x.statut} enRetard={x.en_retard} />
                {x.paye_cents > 0 && x.nature === "loyer" && (
                  <a href={`/espace/${jeton}/quittance/${x.id}`} target="_blank" rel="noopener"
                    className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">
                    {x.statut === "paye" ? "Quittance" : "Reçu"}<span className="sr-only"> de {periodeLisible(x.periode_debut, x.periode_fin)} (PDF)</span>
                  </a>
                )}
              </li>
            ))}
          </ul>
        </Partie>
        <p className="px-1 text-sm text-zinc">Cet espace vous est personnel : ne transmettez pas son adresse. Géré avec {NOM_PRODUIT}.</p>
      </main>
    </div>
  );
}
