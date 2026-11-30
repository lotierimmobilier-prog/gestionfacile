import Link from "next/link";
import { notFound } from "next/navigation";
import { Formulaire } from "@/components/formulaires";
import { adresseDe } from "@/components/logements";
import { EtatEcheance } from "@/components/loyers";
import { BlocDepart } from "@/components/depart";
import { BailSignabail } from "@/components/bail-signabail";
import { partagerDocument } from "@/lib/actions-documents";
import { ajouterColocataire, effacerRepartition, enregistrerRepartition, repartirEgalement, retirerColocataire } from "@/lib/actions-colocation";
import { bpVersPourcent, partsDuBail, partsEgales, repartirMontant } from "@/lib/colocation";
import { envoyerMessageLocataire } from "@/lib/actions-messages";
import { libelleCategorie, formaterTaille } from "@/lib/depot-pdf";
import { VisionneusePdf } from "@/components/visionneuse-pdf";
import { demanderAttestation, envoyerDocument } from "@/lib/actions-courriels";
import { etatAssurance } from "@/lib/assurance";
import { BlocRegularisation, BlocRevision } from "@/components/revision";
import { Champ, Etat, LienBouton, Partie, PartieRepliee, classeSaisie } from "@/components/ui";
import { OuvrirAncre } from "@/components/ouvrir-ancre";
import { estEnCours } from "@/lib/bail-en-cours";
import { annulerPaiement, creerAccesLocataire, encaisser, enregistrerRelance, enregistrerPreavis, modifierLocataire, noterAssurance, noterRecommande, reglerAideLogement, retirerPreavis, revoquerAccesLocataire, supprimerLocation } from "@/lib/actions-locations";
import { LIBELLE_RELANCE, NIVEAU_RECOMMANDE, type Relance, type RelanceDue } from "@/lib/relances";
import { enregistrerMandatSepa } from "@/lib/actions-banque";
import { encaisserDepot } from "@/lib/actions-pro";
import { euros } from "@/lib/argent";
import { aujourdhuiParis, dateLongue, dePeriode, libelleDocument, periodeLisible } from "@/lib/dates";
import { ChampFichier } from "@/components/champ-fichier";
import { PHOTO_MAX_OCTETS } from "@/lib/photo-pdf";
import { ouvreDroitAide } from "@/lib/aide-logement";
import { libelleModeReception, MODES_RECEPTION_PREAVIS } from "@/lib/reprise";
import { estProprietaire, peutGerer } from "@/lib/droits";
import { LIBELLE_BAIL, lireLocation, nomLocataires } from "@/lib/locations";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { EcheanceEtat, Paiement } from "@/lib/types";

export const metadata = { title: "Location" };

const MODES = { virement: "Virement", cheque: "Chèque", especes: "Espèces", prelevement: "Prélèvement", autre: "Autre" } as const;
const PAYEURS = { locataire: "Le locataire", caf: "L'aide au logement", msa: "L'aide au logement", autre: "Un autre payeur" } as const;

export default async function FicheLocation({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ trimestre?: string; regul_debut?: string; regul_fin?: string }>;
}) {
  const { id } = await params;
  const requete = await searchParams;
  const trimestre = [1, 2, 3, 4].includes(Number(requete.trimestre)) ? Number(requete.trimestre) : undefined;
  const c = await contexte();
  const supabase = await supabaseServeur();
  await supabase.rpc("generer_echeances", { p_org: c.organisation.id });
  const location = await lireLocation(id);
  if (!location) notFound();
  const { data: sepa } = c.plan.edition === "pro"
    ? await supabase.from("mandats_sepa_visibles").select("rum, date_signature, titulaire, iban_fin").eq("bail_id", id).eq("statut", "actif").maybeSingle()
    : { data: null };
  const [{ data: e }, { data: p }] = await Promise.all([
    supabase.from("echeances_etat").select("*").eq("bail_id", id).order("periode_debut", { ascending: false }),
    supabase.from("paiements").select("*").eq("bail_id", id).order("date_paiement", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  const [{ data: due }, { data: rel }] = await Promise.all([
    supabase.rpc("relance_a_faire", { p_bail: id }),
    supabase.from("relances").select("*").eq("bail_id", id).order("created_at", { ascending: false }),
  ]);
  const { data: espaceOuvert } = await supabase.rpc("a_fonctionnalite", { p_org: c.organisation.id, p_code: "espace_locataire" });
  const { data: acces } = await supabase.from("acces_locataires_visibles").select("created_at").eq("bail_id", id).maybeSingle();
  const relanceDue = due as RelanceDue | null;
  const { data: traces } = await supabase.from("envois_emails").select("id, objet, destinataire, statut, created_at").eq("bail_id", id).order("created_at", { ascending: false }).limit(5);
  const { data: messagesLus } = await supabase.from("messages_locataires").select("id, destinataire, objet, corps, statut, created_at").eq("bail_id", id).order("created_at", { ascending: false }).limit(10);
  const messages = (messagesLus ?? []) as { id: string; destinataire: string; objet: string; corps: string; statut: "envoye" | "echec"; created_at: string }[];
  const adressesLocataires = location.locataires.map((l) => l.email?.trim().toLowerCase()).filter((e): e is string => !!e);
  const envois = (traces ?? []) as { id: string; objet: string; destinataire: string; statut: "envoye" | "echec"; created_at: string }[];
  const relances = (rel ?? []) as Relance[];
  const echeances = (e ?? []) as EcheanceEtat[];
  const { data: postes } = await supabase.from("relances_recommandes").select("relance_id, poste_le, numero").in("relance_id", relances.map((r) => r.id));
  const recommandes = new Map((postes ?? []).map((x) => [x.relance_id as string, x as { poste_le: string; numero: string | null }]));
  const { data: docsBail } = await supabase.from("documents").select("id, nom, categorie, taille_octets, visible_locataire").or(`bail_id.eq.${id},and(lot_id.eq.${location.lot_id},bail_id.is.null)`).order("created_at", { ascending: false }).limit(20);
  // La liaison avec Signabail : proposée seulement si le serveur est réglé pour elle ; active seulement si le propriétaire l'a demandé.
  const liaisonDisponible = Boolean(process.env.SIGNABAIL_WEBHOOK_SECRET);
  const { data: liaisonSignabail } = liaisonDisponible ? await supabase.from("reglages_liaison").select("signabail_actif").eq("organisation_id", location.organisation_id).maybeSingle() : { data: null };
  const [{ data: revisionsFaites }, { data: departBail }] = await Promise.all([
    supabase.from("revisions").select("id, date_revision, demandee_le").eq("bail_id", id).is("annulee_le", null).order("created_at", { ascending: false }).limit(3),
    supabase.from("departs").select("id").eq("bail_id", id).maybeSingle(),
  ]);
  const { data: soldeLu } = await supabase.from("baux_soldes").select("solde_cents").eq("bail_id", id).maybeSingle();
  // Trop-perçu : ce que le locataire a versé au-delà de tous les loyers appelés. Il est conservé et s'impute tout seul sur les prochaines échéances.
  const avance = Math.max(0, -Number((soldeLu as { solde_cents: number } | null)?.solde_cents ?? 0));
  const { data: preavis } = await supabase.from("preavis_recus").select("recu_le, mode, reduit, fin_preavis, document_id").eq("bail_id", id).maybeSingle();
  const { data: regularisationsFaites } = await supabase.from("regularisations").select("id, periode_debut, periode_fin").eq("bail_id", id).is("annulee_le", null).order("periode_debut", { ascending: false }).limit(5);
  const documentsEnvoyables = [
    ...echeances.filter((x) => x.paye_cents > 0 && x.nature === "loyer").map((x) => ({ valeur: `quittance:${x.id}`, libelle: libelleDocument(x.statut === "paye" ? "Quittance" : "Reçu", x.periode_debut, x.periode_fin) })),
    ...(revisionsFaites ?? []).map((r) => ({ valeur: `revision:${r.id}`, libelle: `Lettre de révision du loyer, ${dateLongue(r.demandee_le as string)}` })),
    ...(regularisationsFaites ?? []).map((r) => ({ valeur: `regularisation:${r.id}`, libelle: `Régularisation des charges du ${dateLongue(r.periode_debut as string)} au ${dateLongue(r.periode_fin as string)}` })),
    ...(departBail ? [{ valeur: `decompte:${departBail.id}`, libelle: "Décompte de sortie" }] : []),
    ...relances.filter((r) => r.niveau !== NIVEAU_RECOMMANDE).map((r) => ({ valeur: `relance:${r.id}`, libelle: `${LIBELLE_RELANCE[r.niveau]} du ${dateLongue(r.date_relance)}` })),
  ];
  const paiements = (p ?? []) as Paiement[];
  const du = echeances.filter((x) => x.en_retard || (x.statut !== "paye" && x.date_echeance <= aujourdhuiParis())).reduce((s, x) => s + x.reste_cents, 0);
  const gerer = peutGerer(c.role);
  const depotRecu = paiements.filter((x) => x.objet === "depot_garantie" && !x.annule_le).reduce((t, x) => t + x.montant_cents, 0);
  const depotAttendu = location.depot_garantie_cents - depotRecu;
  const faits = [
    ["Logement", [location.lot.designation, adresseDe(location.lot)].filter(Boolean).join(", ")],
    ["Bail", `${LIBELLE_BAIL[location.type]}, depuis le ${dateLongue(location.date_debut)}${location.date_fin ? `, jusqu'au ${dateLongue(location.date_fin)}` : ""}`],
    ["Loyer", `${euros(location.loyer_cents)} hors charges${location.charges_cents ? `, ${euros(location.charges_cents)} de ${location.mode_charges === "forfait" ? "forfait de charges" : "provision pour charges"}` : ""}, dû le ${location.jour_echeance === 1 ? "1er" : location.jour_echeance} du mois`],
    ["Dépôt de garantie", location.depot_garantie_cents ? `${euros(location.depot_garantie_cents)}${depotRecu >= location.depot_garantie_cents ? ", reçu" : depotRecu > 0 ? `, dont ${euros(depotRecu)} reçus` : ", pas encore reçu"}` : "Aucun"],
  ];

  // Quelles sections la fiche présente (mêmes conditions qu'avant la réorganisation) : elles servent aussi à la navigation par ancres.
  const ajd = aujourdhuiParis();
  const enCours = estEnCours(location, ajd);
  const afficher = {
    preavis: location.statut === "actif" && (location.type === "vide" || location.type === "meuble" || location.type === "etudiant" || location.type === "mobilite") && (gerer || Boolean(preavis)),
    assurance: gerer && location.statut === "actif" && !location.est_demo && ouvreDroitAide(location.type),
    aide: gerer && location.statut === "actif" && ouvreDroitAide(location.type),
    depot: gerer && depotAttendu > 0 && !location.est_demo,
    locataire: gerer && !location.est_demo,
    revision: location.statut === "actif" && !location.est_demo,
    documents: !location.est_demo,
    depart: !location.est_demo,
    conge: gerer && location.statut === "actif" && (location.type === "vide" || location.type === "meuble"),
    attestationCaf: estProprietaire(c.role) && location.statut === "actif" && ouvreDroitAide(location.type),
  };
  // Même ordre que la page. Les ancres historiques (#charges, #revision, #preavis, #assurance, #aide, #documents, #depart, #espace, #envoi, #message, #relances, #locataire, #supprimer) sont conservées.
  const rubriques = [
    { id: "loyers", libelle: "Loyers", visible: true },
    { id: "paiement", libelle: "Paiement", visible: gerer },
    { id: "depot", libelle: "Dépôt de garantie", visible: afficher.depot },
    { id: "locataire", libelle: "Locataire", visible: afficher.locataire },
    { id: "bail", libelle: "Bail", visible: true },
    { id: "documents", libelle: "Documents", visible: afficher.documents },
    { id: "revision", libelle: "Révision", visible: afficher.revision },
    { id: "charges", libelle: "Charges", visible: afficher.revision },
    { id: "aide", libelle: "Aide au logement", visible: afficher.aide },
    { id: "assurance", libelle: "Assurance", visible: afficher.assurance },
    { id: "preavis", libelle: "Préavis", visible: afficher.preavis },
    { id: "depart", libelle: "Départ", visible: afficher.depart },
  ].filter((r) => r.visible);

  return (
    <div className="space-y-10">
      <header className="px-1">
        <p className="text-[15px] font-semibold text-email"><Link href="/locations" className="underline-offset-4 hover:underline">Locations</Link></p>
        <h1 className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-[40px]">
          {nomLocataires(location)}
          {location.est_demo && <Etat ton="marque">Exemple</Etat>}
          {!enCours && <Etat>Terminée</Etat>}
          {enCours && location.date_fin && <Etat ton="alerte">Sortie le {dateLongue(location.date_fin)}</Etat>}
        </h1>
        <p className="mt-2 text-lg text-zinc">
          {du > 100 ? <span className="font-semibold text-tampon">{euros(du)} à recevoir.</span> : "Les loyers sont à jour."}
          {avance > 0 && <span className="chiffres font-semibold text-email"> Avance de {euros(avance)} : elle sera déduite des prochains loyers.</span>}
        </p>
      </header>

      <OuvrirAncre />
      <nav aria-label="Sections de la fiche" className="sticky top-0 z-20 bg-lave/95 py-2 backdrop-blur">
        <ul className="flex gap-2 overflow-x-auto whitespace-nowrap pb-1 text-[15px]">
          {rubriques.map((r) => (
            <li key={r.id}><a href={`#${r.id}`} className="inline-flex min-h-10 items-center rounded-full border border-filet bg-page px-4 font-semibold text-email hover:bg-email-pale">{r.libelle}</a></li>
          ))}
        </ul>
      </nav>

      {/* 1. Loyers et paiement */}
      <div className="grid gap-8 lg:grid-cols-[1.35fr_1fr]">
        <Partie titre="Loyers" id="loyers">
          {echeances.length === 0 ? <p className="text-zinc">Le premier loyer sera appelé à la date d'entrée.</p> : (
            <ul className="divide-y divide-filet">
              {echeances.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3.5 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1 basis-40">
                    <h3 className="font-semibold first-letter:uppercase">{x.nature === "regularisation" ? "Régularisation des charges" : x.nature === "remboursement" ? "Loyers payés d'avance, remboursés" : periodeLisible(x.periode_debut, x.periode_fin)}</h3>
                    <p className="chiffres text-sm text-zinc">
                      {euros(x.total_cents)}, dû le {dateLongue(x.date_echeance)}
                      {x.statut === "partiel" && `. Reçu ${euros(x.paye_cents)}, reste ${euros(x.reste_cents)}`}
                    </p>
                  </div>
                  <EtatEcheance statut={x.statut} enRetard={x.en_retard} />
                  {x.paye_cents > 0 && x.nature === "loyer" && (
                    <a href={`/locations/${id}/document/${x.id}`} target="_blank" rel="noopener"
                      className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">
                      {x.statut === "paye" ? "Quittance" : "Reçu"}<span className="sr-only"> {dePeriode(periodeLisible(x.periode_debut, x.periode_fin))} (PDF)</span>
                    </a>
                  )}
                  {x.paye_cents > 0 && x.nature === "loyer" && x.statut === "paye" && partsDuBail(location.locataires) && location.locataires.map((p) => (
                    <a key={p.id} href={`/locations/${id}/document/${x.id}?locataire=${p.id}`} target="_blank" rel="noopener"
                      className="rounded-full border border-filet px-4 py-2 text-sm font-semibold text-email hover:bg-email-pale">
                      Quittance de {p.prenom || p.nom}<span className="sr-only"> pour {periodeLisible(x.periode_debut, x.periode_fin)} (PDF)</span>
                    </a>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </Partie>

        <div className="space-y-8">
          {gerer && (
            <Partie titre="Enregistrer un paiement" id="paiement">
              <Formulaire action={encaisser} envoyer="Enregistrer le paiement">
                <input type="hidden" name="bail" value={id} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Champ libelle="Montant reçu (€)" aide="Le montant s'impute d'abord sur le loyer le plus ancien encore dû. Une différence d'un euro au plus est tolérée.">
                    <input name="montant" inputMode="decimal" required defaultValue={du > 0 ? (du / 100).toFixed(2).replace(".", ",") : ""} className={classeSaisie} />
                  </Champ>
                  <Champ libelle="Date du paiement"><input name="date" type="date" required defaultValue={aujourdhuiParis()} max={aujourdhuiParis()} className={classeSaisie} /></Champ>
                  <Champ libelle="Moyen de paiement">
                    <select name="mode" className={classeSaisie}>{Object.entries(MODES).map(([v, lib]) => <option key={v} value={v}>{lib}</option>)}</select>
                  </Champ>
                  <Champ libelle="Payé par">
                    <select name="payeur" className={classeSaisie}>{Object.entries(PAYEURS).filter(([v]) => v !== "msa").map(([v, lib]) => <option key={v} value={v}>{lib}</option>)}</select>
                  </Champ>
                  <label className="flex items-start gap-3 sm:col-span-2">
                    <input type="checkbox" name="aide_mensuelle" defaultChecked className="mt-1 h-5 w-5 accent-email" />
                    <span className="text-[15px]"><span className="font-semibold">Versement mensuel de l'aide</span><br /><span className="text-zinc">Ne concerne que l'aide au logement (CAF ou MSA). Cochée, la somme devient l'aide prévue sur les prochains appels de loyer. Décochez-la pour un versement de rattrapage (un reliquat, un mois en retard) : il règle le loyer sans changer la prévision.</span></span>
                  </label>
                </div>
              </Formulaire>
            </Partie>
          )}

          {c.plan.edition === "pro" && location.statut === "actif" && !location.est_demo && (
            <Partie titre="Prélèvement automatique">
              {sepa && <p className="mb-4 text-[15px]">Mandat {sepa.rum}, signé le {dateLongue(sepa.date_signature)} : compte de {sepa.titulaire}, IBAN se terminant par <strong>{sepa.iban_fin}</strong>.</p>}
              {gerer && (
                <details>
                  <summary className="cursor-pointer text-[15px] font-semibold text-email">{sepa ? "Remplacer le mandat de prélèvement" : "Enregistrer un mandat de prélèvement"}</summary>
                  <Formulaire action={enregistrerMandatSepa} envoyer="Enregistrer le mandat" className="mt-4">
                    <input type="hidden" name="bail" value={id} />
                    <Champ libelle="Titulaire du compte à prélever"><input name="titulaire" required defaultValue={nomLocataires(location)} className={classeSaisie} /></Champ>
                    <Champ libelle="IBAN du locataire" aide="Il est chiffré dès son enregistrement. Le locataire doit avoir signé un mandat de prélèvement SEPA à votre profit."><input name="iban" required autoComplete="off" className={classeSaisie} /></Champ>
                    <Champ libelle="Mandat signé le"><input name="date_signature" type="date" required max={aujourdhuiParis()} defaultValue={aujourdhuiParis()} className={classeSaisie} /></Champ>
                  </Formulaire>
                </details>
              )}
            </Partie>
          )}
        </div>
      </div>

      {(relanceDue || relances.length > 0) && !location.est_demo && (
        <Partie titre="Relances" id="relances">
          {relanceDue && (
            <div className="mb-5 max-w-2xl">
              <p>
                <span className="font-semibold">{LIBELLE_RELANCE[relanceDue.niveau]} à envoyer.</span>{" "}
                <span className="text-zinc">{relanceDue.jours_retard} jours de retard, {euros(relanceDue.reste_cents)} à réclamer.</span>
              </p>
              {gerer && (
                <Formulaire action={enregistrerRelance} envoyer={relanceDue.niveau === NIVEAU_RECOMMANDE ? "Préparer la mise en demeure" : "Préparer la lettre de relance"} className="mt-3">
                  <input type="hidden" name="bail" value={id} />
                </Formulaire>
              )}
            </div>
          )}
          {relances.length > 0 && (
            <ul className="divide-y divide-filet">
              {relances.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                  <p className="chiffres min-w-0 flex-1 basis-56">
                    <span className="font-semibold">{LIBELLE_RELANCE[r.niveau]}</span> du {dateLongue(r.date_relance)}, pour {euros(r.reste_cents)}
                  </p>
                  {r.automatique && <Etat ton="neutre">Automatique</Etat>}
                  <a href={`/locations/${id}/relance/${r.id}`} target="_blank" rel="noopener"
                    className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">Lettre de relance<span className="sr-only"> du {dateLongue(r.date_relance)} (PDF)</span></a>
                  {r.niveau === NIVEAU_RECOMMANDE && (recommandes.has(r.id) ? (
                    <p className="basis-full text-[15px] text-zinc">Postée en recommandé le {dateLongue(recommandes.get(r.id)!.poste_le)}{recommandes.get(r.id)!.numero && `, n° ${recommandes.get(r.id)!.numero}`}.</p>
                  ) : gerer && (
                    <Formulaire action={noterRecommande} envoyer="Noter le recommandé" className="basis-full rounded-2xl bg-lave p-4">
                      <input type="hidden" name="relance" value={r.id} />
                      <p className="text-[15px]"><strong>À poster en lettre recommandée avec avis de réception.</strong> Imprimez la lettre, signez-la, puis notez ici son dépôt.</p>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Champ libelle="Déposée à La Poste le"><input name="date" type="date" required min={r.date_relance} max={aujourdhuiParis()} defaultValue={aujourdhuiParis()} className={classeSaisie} /></Champ>
                        <Champ libelle="Numéro du recommandé" aide="Il figure sur la preuve de dépôt. Facultatif."><input name="numero" maxLength={40} className={classeSaisie} /></Champ>
                      </div>
                    </Formulaire>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </Partie>
      )}

      {paiements.length > 0 && (
        <Partie titre="Paiements reçus">
          <ul className="divide-y divide-filet">
            {paiements.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3.5 first:pt-0 last:pb-0">
                <p className={`chiffres min-w-0 flex-1 basis-56 ${x.annule_le ? "text-zinc line-through" : ""}`}>
                  <span className="font-semibold">{euros(x.montant_cents)}</span>{" "}
                  le {dateLongue(x.date_paiement)},{" "}
                  {x.origine === "regularisation" ? "trop-perçu de charges crédité" : MODES[x.mode as keyof typeof MODES]?.toLowerCase()}
                  {x.objet === "depot_garantie" && ", dépôt de garantie"}
                  {x.origine !== "regularisation" && x.payeur !== "locataire" && `, ${PAYEURS[x.payeur as keyof typeof PAYEURS]?.toLowerCase()}`}
                  {x.note?.startsWith("Relevé bancaire") && <span className="block break-words text-sm font-normal text-zinc">{x.note}</span>}
                </p>
                {x.annule_le ? <Etat>Annulé{x.annulation_motif ? ` : ${x.annulation_motif}` : ""}</Etat> : gerer && x.origine === "encaissement" && (
                  <form action={annulerPaiement} className="flex items-center gap-2">
                    <input type="hidden" name="paiement" value={x.id} />
                    <input name="motif" aria-label={`Motif d'annulation du paiement de ${euros(x.montant_cents)}`} placeholder="Motif (chèque impayé…)" className="min-h-10 w-48 rounded-full border border-filet px-3 text-sm" />
                    <button className="rounded-full px-3 py-2 text-sm font-semibold text-tampon hover:bg-tampon-pale">Annuler ce paiement</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </Partie>
      )}

      {afficher.depot && (
        <Partie titre="Dépôt de garantie" id="depot">
          <p className="mb-4 text-[15px] text-zinc">Il s'encaisse à part : il ne règle aucun loyer et n'entre pas dans les honoraires.</p>
          <Formulaire action={encaisserDepot} envoyer="Enregistrer le dépôt reçu">
            <input type="hidden" name="bail" value={id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Dépôt reçu (€)"><input name="montant" inputMode="decimal" required defaultValue={(depotAttendu / 100).toFixed(2).replace(".", ",")} className={classeSaisie} /></Champ>
              <Champ libelle="Reçu le"><input name="date" type="date" required defaultValue={aujourdhuiParis()} max={aujourdhuiParis()} className={classeSaisie} /></Champ>
            </div>
          </Formulaire>
        </Partie>
      )}

      {/* 2. Le locataire, le bail */}
      <div className={`grid gap-8 ${afficher.locataire ? "lg:grid-cols-[1.35fr_1fr]" : ""}`}>
        {afficher.locataire && (
          <Partie titre={location.locataires.length > 1 ? "Les locataires (colocation)" : "Le locataire"} id="locataire">
            {location.locataires.map((l) => (
              <details key={l.id} className="border-b border-filet py-3 first:pt-0 last:border-0 last:pb-0">
                <summary className="cursor-pointer text-[15px]"><span className="font-semibold">{[l.prenom, l.nom].filter(Boolean).join(" ")}</span>
                  <span className="text-zinc">{l.email ? `, ${l.email}` : ", sans adresse e-mail"}{l.quote_part_bp ? `, ${bpVersPourcent(l.quote_part_bp)} du loyer` : ""}</span> <span className="font-semibold text-email">Modifier</span></summary>
                <Formulaire key={`${l.id}-${l.prenom}-${l.nom}-${l.email}-${l.telephone}`} action={modifierLocataire} envoyer="Enregistrer le locataire" className="mt-4">
                  <input type="hidden" name="locataire" value={l.id} /><input type="hidden" name="civilite" value={l.civilite ?? ""} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Champ libelle="Prénom"><input name="prenom" defaultValue={l.prenom} className={classeSaisie} /></Champ>
                    <Champ libelle="Nom"><input name="nom" required defaultValue={l.nom} className={classeSaisie} /></Champ>
                    <Champ libelle="E-mail du locataire"><input name="email" type="email" defaultValue={l.email ?? ""} className={classeSaisie} /></Champ>
                    <Champ libelle="Téléphone"><input name="telephone" type="tel" defaultValue={l.telephone ?? ""} className={classeSaisie} /></Champ>
                  </div>
                </Formulaire>
                <p className="mt-2 text-[15px]"><Link href={`/locataires/${l.id}`} className="font-semibold text-email underline-offset-4 hover:underline">Ouvrir la fiche du locataire</Link></p>
                {location.locataires.length > 1 && (
                  <form action={retirerColocataire} className="mt-2"><input type="hidden" name="bail" value={id} /><input type="hidden" name="locataire" value={l.id} />
                    <button className="min-h-11 rounded-full px-4 text-[15px] font-semibold text-tampon hover:bg-tampon-pale">Retirer du bail<span className="sr-only"> {[l.prenom, l.nom].filter(Boolean).join(" ")}</span></button>
                    <span className="ml-2 text-sm text-zinc">La répartition du loyer est alors à refaire.</span></form>
                )}
              </details>
            ))}

            {location.locataires.length > 1 && (() => {
              const parts = partsDuBail(location.locataires);
              const total = location.loyer_cents + location.charges_cents;
              const montants = parts ? repartirMontant(total, parts) : null;
              const egales = partsEgales(location.locataires.length);
              return (
                <div className="mt-6 border-t border-filet pt-5">
                  <h3 className="text-lg font-semibold">Répartition du loyer</h3>
                  <p className="mt-1 max-w-xl text-[15px] text-zinc">
                    {parts ? `Chaque colocataire règle sa part du loyer et des charges (${euros(total)} par mois en tout).` : "Aucune répartition : la colocation est traitée comme solidaire, chacun étant tenu de la totalité si votre bail le prévoit (à vérifier dans votre contrat)."}
                  </p>
                  {montants && (
                    <ul className="chiffres mt-3 max-w-xl divide-y divide-filet text-[15px]">
                      {location.locataires.map((l) => <li key={l.id} className="flex justify-between gap-4 py-2"><span>{[l.prenom, l.nom].filter(Boolean).join(" ")} <span className="text-zinc">({bpVersPourcent(l.quote_part_bp ?? 0)})</span></span><strong>{euros(montants.get(l.id) ?? 0)}</strong></li>)}
                    </ul>
                  )}
                  <Formulaire action={enregistrerRepartition} envoyer="Enregistrer la répartition" className="mt-4 max-w-xl">
                    <input type="hidden" name="bail" value={id} />
                    <div className="grid gap-4 sm:grid-cols-2">
                      {location.locataires.map((l, i) => (
                        <Champ key={l.id} libelle={`Part de ${[l.prenom, l.nom].filter(Boolean).join(" ")} (%)`}>
                          <input name={`part_${l.id}`} inputMode="decimal" required defaultValue={bpVersPourcent(l.quote_part_bp ?? egales[i]).replace(" %", "")} className={classeSaisie} />
                        </Champ>
                      ))}
                    </div>
                  </Formulaire>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <form action={repartirEgalement}><input type="hidden" name="bail" value={id} />{location.locataires.map((l) => <input key={l.id} type="hidden" name="locataire" value={l.id} />)}
                      <button className="min-h-11 rounded-full bg-email-pale px-4 text-[15px] font-semibold text-email hover:bg-email hover:text-white">Répartir également</button></form>
                    {parts && <form action={effacerRepartition}><input type="hidden" name="bail" value={id} />
                      <button className="min-h-11 rounded-full px-4 text-[15px] font-semibold text-tampon hover:bg-tampon-pale">Supprimer la répartition</button></form>}
                  </div>
                  <p className="mt-3 max-w-xl text-sm text-zinc">Les paiements restent enregistrés pour le bail entier : la répartition sert à calculer et à documenter la part de chacun.</p>
                </div>
              );
            })()}

            {location.statut === "actif" && (
              <details className="mt-6 border-t border-filet pt-4">
                <summary className="min-h-11 cursor-pointer py-2 text-[15px] font-semibold text-email">Ajouter un colocataire</summary>
                <Formulaire action={ajouterColocataire} envoyer="Ajouter au bail" className="mt-2 max-w-xl">
                  <input type="hidden" name="bail" value={id} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Champ libelle="Prénom"><input name="prenom" className={classeSaisie} /></Champ>
                    <Champ libelle="Nom"><input name="nom" required className={classeSaisie} /></Champ>
                    <Champ libelle="E-mail"><input name="email" type="email" className={classeSaisie} /></Champ>
                    <Champ libelle="Téléphone"><input name="telephone" type="tel" className={classeSaisie} /></Champ>
                  </div>
                </Formulaire>
              </details>
            )}
          </Partie>
        )}

        <Partie titre="Le bail" id="bail">
          <dl className="divide-y divide-filet">
            {faits.map(([libelle, valeur]) => (
              <div key={libelle} className="py-3 first:pt-0 last:pb-0">
                <dt className="text-sm text-zinc">{libelle}</dt><dd className="font-medium">{valeur}</dd>
              </div>
            ))}
          </dl>
          {!location.est_demo && <BailSignabail aUnBail={(docsBail ?? []).some((x) => x.categorie === "bail")} liaisonDisponible={liaisonDisponible} liaisonActive={Boolean(liaisonSignabail?.signabail_actif)} gerer={gerer} />}
        </Partie>
      </div>

      {/* 3. Documents, envois, messages, espace du locataire */}
      {!location.est_demo && (
        <Partie titre="Documents de la location" id="documents">
          {(docsBail ?? []).length === 0 ? <p className="text-[15px] text-zinc">Aucun document rangé ici : bail, état des lieux, attestation d'assurance…</p> : (
            <ul className="divide-y divide-filet text-[15px]">
              {(docsBail ?? []).map((x) => (
                <li key={x.id as string} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
                  <p className="min-w-0 flex-1 basis-56 break-words"><span className="font-semibold">{x.nom as string}</span> <span className="text-zinc">{libelleCategorie(x.categorie as string)}, {formaterTaille(x.taille_octets as number)}</span>{x.visible_locataire ? <> <Etat ton="ok">Partagé avec le locataire</Etat></> : null}</p>
                  {gerer && (
                    <form action={partagerDocument}><input type="hidden" name="document" value={x.id as string} /><input type="hidden" name="visible" value={x.visible_locataire ? "non" : "oui"} />
                      <button className="font-semibold text-email underline-offset-4 hover:underline">{x.visible_locataire ? "Retirer le partage" : "Partager avec le locataire"}<span className="sr-only"> {x.nom as string}</span></button></form>
                  )}
                  <VisionneusePdf src={`/documents/${x.id}/voir`} nom={x.nom as string} className="mr-3 font-semibold text-email underline-offset-4 hover:underline" />
                  <a href={`/documents/${x.id}/telecharger`} className="font-semibold text-email underline-offset-4 hover:underline">Télécharger<span className="sr-only"> {x.nom as string}</span></a>
                </li>
              ))}
            </ul>
          )}
          {gerer && <LienBouton href={`/documents?bail=${id}#ajouter`} ton="contour" className="mt-4">Ajouter un document</LienBouton>}
        </Partie>
      )}

      {!location.est_demo && (documentsEnvoyables.length > 0 || envois.length > 0) && (
        <Partie titre="Envoyer par e-mail" id="envoi">
          {gerer && documentsEnvoyables.length > 0 && (
            <Formulaire action={envoyerDocument} envoyer="Envoyer au locataire" className="max-w-2xl">
              <input type="hidden" name="bail" value={id} />
              <p className="text-[15px] text-zinc">Le document part en pièce jointe, à votre nom. La régularisation des charges est en plus déposée dans l\'espace du locataire. Si le locataire répond, sa réponse arrive dans votre messagerie.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Champ libelle="Document à envoyer">
                  <select name="document" required className={classeSaisie}>
                    {documentsEnvoyables.map((d) => <option key={d.valeur} value={d.valeur}>{d.libelle}</option>)}
                  </select>
                </Champ>
                <Champ libelle="Adresse e-mail du locataire"><input name="destinataire" type="email" required defaultValue={location.locataires.find((l) => l.email)?.email ?? ""} className={classeSaisie} /></Champ>
              </div>
            </Formulaire>
          )}
          {envois.length > 0 && (
            <ul className={`divide-y divide-filet text-[15px] ${gerer && documentsEnvoyables.length > 0 ? "mt-6 border-t border-filet pt-4" : ""}`}>
              {envois.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
                  <p className="min-w-0 flex-1 basis-56"><span className="font-semibold">{e.objet}</span>, à {e.destinataire}, le {dateLongue(e.created_at.slice(0, 10))}</p>
                  <Etat ton={e.statut === "envoye" ? "ok" : "bloquant"}>{e.statut === "envoye" ? "Envoyé" : "Non parti"}</Etat>
                </li>
              ))}
            </ul>
          )}
        </Partie>
      )}

      {!location.est_demo && (gerer || messages.length > 0) && (
        <Partie titre="Écrire au locataire" id="message">
          {gerer && (adressesLocataires.length > 0 ? (
            <Formulaire action={envoyerMessageLocataire} envoyer="Envoyer le message" className="max-w-2xl">
              <input type="hidden" name="bail" value={id} />
              <p className="text-[15px] text-zinc">Votre message part par e-mail, en votre nom. Le locataire vous répond directement dans votre messagerie. Vingt messages par jour au plus.</p>
              {adressesLocataires.length > 1 && (
                <fieldset><legend className="text-[15px] font-semibold">À qui ?</legend>
                  <div className="mt-1 space-y-1">{adressesLocataires.map((e) => <label key={e} className="flex items-center gap-2 text-[15px]"><input type="checkbox" name="destinataire" value={e} defaultChecked className="h-4 w-4 accent-email" />{e}</label>)}</div>
                </fieldset>
              )}
              <Champ libelle="Objet"><input name="objet" required minLength={3} maxLength={150} placeholder="Passage du plombier mardi" className={classeSaisie} /></Champ>
              <Champ libelle="Message"><textarea name="corps" required rows={5} maxLength={5000} className={`${classeSaisie} py-3`} /></Champ>
            </Formulaire>
          ) : <p className="text-[15px] text-zinc">Aucun locataire de cette location n'a d'adresse e-mail enregistrée : ajoutez-la sur sa fiche pour pouvoir lui écrire d'ici.</p>)}
          {messages.length > 0 && (
            <ul className={`divide-y divide-filet text-[15px] ${gerer && adressesLocataires.length > 0 ? "mt-6 border-t border-filet pt-4" : ""}`}>
              {messages.map((m) => (
                <li key={m.id} className="py-2.5 first:pt-0 last:pb-0">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1">
                      <span><span className="font-semibold">{m.objet}</span> <span className="text-zinc">à {m.destinataire}, le {dateLongue(m.created_at.slice(0, 10))}</span></span>
                      <Etat ton={m.statut === "envoye" ? "ok" : "bloquant"}>{m.statut === "envoye" ? "Envoyé" : "Non parti"}</Etat>
                    </summary>
                    <p className="mt-2 whitespace-pre-line text-zinc">{m.corps}</p>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Partie>
      )}

      {espaceOuvert && !location.est_demo && (
        <Partie titre="Espace du locataire" id="espace">
          <p className="max-w-2xl text-[15px] text-zinc">
            Un lien personnel permet au locataire de consulter ses loyers et de télécharger ses quittances, sans compte ni mot de passe.
            {acces ? ` Un lien est actif depuis le ${dateLongue(acces.created_at.slice(0, 10))}.` : " Aucun lien n'est actif."}
          </p>
          {gerer && (
            <div className="mt-4 flex flex-wrap items-start gap-4">
              <Formulaire action={creerAccesLocataire} envoyer={acces ? "Créer un nouveau lien" : "Créer le lien d'accès"} className="max-w-2xl break-all">
                <input type="hidden" name="bail" value={id} />
                {location.locataires.some((l) => l.email) && (
                  <label className="flex items-start gap-3 text-[15px] break-normal"><input type="checkbox" name="envoyer" defaultChecked className="mt-1 h-5 w-5 accent-(--color-email)" /><span>Envoyer ce lien au locataire par e-mail</span></label>
                )}
              </Formulaire>
              {acces && (
                <form action={revoquerAccesLocataire}>
                  <input type="hidden" name="bail" value={id} />
                  <button className="min-h-12 rounded-full px-4 text-[15px] font-semibold text-tampon hover:bg-tampon-pale">Désactiver le lien</button>
                </form>
              )}
            </div>
          )}
        </Partie>
      )}

      {/* 4. Révision, régularisation, aide au logement, attestation, assurance */}
      {afficher.revision && (
        <div className="grid gap-8 lg:grid-cols-2">
          <Partie titre="Révision du loyer" id="revision"><BlocRevision bail={location} trimestre={trimestre} gerer={gerer} /></Partie>
          <Partie titre="Régularisation des charges" id="charges">
            <BlocRegularisation bail={location} debut={requete.regul_debut} fin={requete.regul_fin} gerer={gerer} />
          </Partie>
        </div>
      )}

      {afficher.aide && (
        <Partie titre="Aide au logement (CAF ou MSA)" id="aide">
          <Formulaire auto action={reglerAideLogement} envoyer="Enregistrer" className="max-w-2xl">
            <input type="hidden" name="bail" value={id} />
            <p className="text-[15px] text-zinc">Si le locataire reçoit une aide versée directement à vous, elle figure sur l'appel de loyer du 25 : le locataire voit le montant prévisionnel qu'il aura à payer. Le montant retenu est le dernier connu : quand vous enregistrez le versement mensuel de l'aide au logement (case cochée), il est mis à jour tout seul pour le mois suivant ; un versement de rattrapage ne le change pas.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Organisme">
                <select name="organisme" defaultValue={location.aide_organisme ?? "caf"} className={classeSaisie}><option value="caf">CAF</option><option value="msa">MSA</option></select>
              </Champ>
              <Champ libelle="Montant mensuel prévisionnel (€)" aide={location.aide_maj_le ? `Dernier montant retenu le ${dateLongue(location.aide_maj_le)}. Videz le champ pour retirer l'aide.` : "Videz le champ pour retirer l'aide."}>
                <input name="montant" inputMode="decimal" defaultValue={location.aide_cents ? String((location.aide_cents / 100).toFixed(2)).replace(".", ",") : ""} placeholder="250,00" className={classeSaisie} />
              </Champ>
            </div>
          </Formulaire>
        </Partie>
      )}

      {!location.est_demo && afficher.attestationCaf && (
        <Partie titre="Attestation de loyer pour la CAF" id="attestation-caf">
          <p className="max-w-2xl text-[15px] text-zinc">Sur demande du locataire : le formulaire officiel de la CAF ou de la MSA (Cerfa 10842), prérempli avec ce bail. Relisez-le, signez-le, puis envoyez-le vous-même. Elle n'est jamais envoyée automatiquement et seul le propriétaire du compte peut la délivrer.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <LienBouton href={`/locations/${id}/attestation-caf`} target="_blank" ton="contour">Attestation, versement au locataire</LienBouton>
            <LienBouton href={`/locations/${id}/attestation-caf?direct=1`} target="_blank" ton="contour">Attestation, aide versée au bailleur</LienBouton>
          </div>
        </Partie>
      )}

      {afficher.assurance && (() => {
        const assurance = etatAssurance(location.assurance_fin, aujourdhuiParis());
        return (
          <Partie titre="Assurance du locataire" id="assurance">
            <p className="max-w-2xl text-[15px] text-zinc">Le locataire d'un logement loué avec un bail d'habitation doit justifier de son assurance habitation à la remise des clés, puis une fois par an, à la demande du propriétaire. Notez ici la date de fin de l'attestation qu'il vous remet : Quittancio vous prévient avant qu'elle n'arrive à terme.</p>
            <p className="mt-3"><Etat ton={assurance.code === "valable" ? "ok" : assurance.code === "bientot" ? "neutre" : "bloquant"}>{assurance.libelle}</Etat></p>
            <Formulaire auto key={location.assurance_fin ?? "aucune"} action={noterAssurance} envoyer="Enregistrer" className="mt-4 max-w-2xl">
              <input type="hidden" name="bail" value={id} />
              <Champ libelle="Attestation valable jusqu'au" aide="Laissez vide si vous n'avez pas encore d'attestation.">
                <input name="fin" type="date" defaultValue={location.assurance_fin ?? ""} className={classeSaisie} />
              </Champ>
            </Formulaire>
            {location.locataires.some((l) => l.email) && (
              <Formulaire action={demanderAttestation} envoyer="Demander l'attestation au locataire" className="mt-5 max-w-2xl border-t border-filet pt-5">
                <input type="hidden" name="bail" value={id} />
                <Champ libelle="Adresse e-mail du locataire" aide="Il répond à votre message en joignant son attestation.">
                  <input name="destinataire" type="email" required defaultValue={location.locataires.find((l) => l.email)?.email ?? ""} className={classeSaisie} />
                </Champ>
              </Formulaire>
            )}
          </Partie>
        );
      })()}

      {/* 5. Préavis, départ, congé : repliés par défaut */}
      {afficher.preavis && (
        <PartieRepliee titre="Préavis du locataire" id="preavis" resume={preavis ? <Etat ton="alerte">Reçu le {dateLongue(preavis.recu_le as string)}</Etat> : undefined}>
          {preavis && (
            <div className="rounded-2xl bg-lave p-5">
              <p className="text-lg font-semibold">Préavis reçu le {dateLongue(preavis.recu_le as string)}</p>
              <p className="mt-1 text-[15px] text-zinc">{libelleModeReception(preavis.mode as string)}. {preavis.reduit ? "Préavis réduit." : ""} Le préavis se termine le <strong className="text-encre">{dateLongue(preavis.fin_preavis as string)}</strong> : le locataire peut quitter le logement jusqu'à cette date. Pensez à fixer l'état des lieux de sortie.</p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {preavis.document_id && (
                  <>
                    <VisionneusePdf src={`/documents/${preavis.document_id}/voir`} nom="courrier de préavis" className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white" />
                    <a href={`/documents/${preavis.document_id}/telecharger`} className="text-sm font-semibold text-email underline-offset-4 hover:underline">Télécharger le courrier</a>
                  </>
                )}
                <LienBouton href={`/departs`} ton="discret">Préparer le départ</LienBouton>
                {gerer && <form action={retirerPreavis}><input type="hidden" name="bail" value={id} /><button className="rounded-full px-3 py-2 text-sm font-semibold text-tampon hover:bg-tampon-pale">Retirer ce préavis</button></form>}
              </div>
            </div>
          )}
          {gerer && (
            <Formulaire action={enregistrerPreavis} envoyer={preavis ? "Remplacer le préavis" : "Enregistrer le préavis"} className="mt-5 max-w-2xl">
              <input type="hidden" name="bail" value={id} />
              <p className="text-[15px] text-zinc">Le locataire vous a donné congé : notez quand vous l'avez reçu et par quelle voie. Le préavis est de {location.type === "vide" ? "3 mois, réduit à 1 mois en zone tendue ou dans les cas prévus par la loi" : "1 mois"} ; il court à partir de la réception (pour une recommandée, la date de première présentation).</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Champ libelle="Reçu le"><input name="recu_le" type="date" required max={aujourdhuiParis()} defaultValue={preavis ? (preavis.recu_le as string) : aujourdhuiParis()} className={classeSaisie} /></Champ>
                <Champ libelle="Méthode de réception">
                  <select name="mode" required defaultValue={(preavis?.mode as string) ?? ""} className={classeSaisie}>
                    <option value="" disabled>Choisir…</option>
                    {MODES_RECEPTION_PREAVIS.map((m) => <option key={m.code} value={m.code}>{m.libelle}</option>)}
                  </select>
                </Champ>
              </div>
              {location.type === "vide" && (
                <label className="flex items-start gap-3 text-[15px]"><input type="checkbox" name="reduit" defaultChecked={Boolean(preavis?.reduit)} className="mt-1 h-5 w-5 accent-(--color-email)" /><span>Préavis réduit à 1 mois <span className="text-zinc">(zone tendue ou motif prévu par la loi, justificatif joint au courrier)</span></span></label>
              )}
              <div>
                <ChampFichier nom="fichier" libelle="Courrier du locataire (PDF ou photo)" accept="application/pdf,.pdf,image/jpeg,image/png,image/webp" maxOctets={PHOTO_MAX_OCTETS} className={classeSaisie} />
                <p className="mt-1 text-sm text-zinc">Rangé aussi dans « Documents » de cette location, type « Courrier ».</p>
              </div>
            </Formulaire>
          )}
        </PartieRepliee>
      )}

      {afficher.depart && (
        <PartieRepliee titre="Départ du locataire" id="depart" resume={departBail ? <Etat ton="marque">Départ ouvert</Etat> : undefined}><BlocDepart bail={location} gerer={gerer} /></PartieRepliee>
      )}

      {!location.est_demo && afficher.conge && (
        <PartieRepliee titre="Congé : reprise ou vente du logement" id="conge">
          <p className="max-w-2xl text-[15px] text-zinc">Vous voulez reprendre le logement pour l'habiter ou y loger un proche, ou le vendre : la lettre de congé, le planning à respecter date par date et, pour une vente, l'offre au locataire avec le prix.</p>
          <LienBouton href={`/locations/${id}/reprise`} ton="contour" className="mt-3">Préparer un congé : reprise ou vente</LienBouton>
        </PartieRepliee>
      )}

      {/* 6. Suppression */}
      {gerer && !location.est_demo && paiements.length === 0 && (
        <Partie titre="Erreur de saisie ?" id="supprimer">
          <details>
            <summary className="cursor-pointer text-[15px] font-semibold text-email">Supprimer cette location pour la saisir à nouveau</summary>
            <Formulaire action={supprimerLocation} envoyer="Supprimer cette location" className="mt-4 max-w-2xl">
              <input type="hidden" name="bail" value={id} />
              <p className="text-[15px] text-zinc">Aucun paiement n'est enregistré : la location, ses loyers appelés et ses relances sont effacés, et le logement redevient libre. Une fois un paiement reçu, la location ne se supprime plus : elle se termine par le départ du locataire.</p>
              <label className="flex items-start gap-3 text-[15px]"><input type="checkbox" name="confirmer" className="mt-1 h-5 w-5 accent-(--color-email)" /><span>Je confirme la suppression de cette location.</span></label>
            </Formulaire>
          </details>
        </Partie>
      )}
    </div>
  );
}
