import Link from "next/link";
import { Chapitres } from "@/components/accueil/chapitres";
import { SimulateurPrix } from "@/components/accueil/simulateur-prix";
import { LoyersEnDirect } from "@/components/accueil/loyers-en-direct";
import { TitreVivant } from "@/components/accueil/titre-vivant";
import { TuileLumineuse } from "@/components/accueil/tuile-lumineuse";
import { JsonLd, donneesFaq, donneesLogiciel, donneesSite } from "@/components/donnees-structurees";
import { LienBouton, Signature } from "@/components/ui";
import { faq } from "@/contenu/faq";
import { GUIDES } from "@/contenu/guides";
import { lotsGratuits } from "@/lib/offre-gratuite";
import { premierPrix, prixIllimite } from "@/lib/tarifs";
import { paliersPlus } from "@/lib/tarifs-serveur";
import { ouverteAuPublic, synchroDisponible } from "@/lib/open-banking-api";
import { NOM_PRODUIT } from "@/lib/produit";

// Les trois chapitres : le texte à gauche, l'écran du téléphone à droite (exemples, sans chiffres réels).
const ligneLoyer = (nom: string, montant: string, etat: string, ton: string) => (
  <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-filet bg-page px-3.5 py-3 text-[15px]">
    <span>{nom}<span className="chiffres block text-[13px] text-zinc">{montant}</span></span><span className={`font-semibold ${ton}`}>{etat}</span>
  </div>
);
const interrupteur = (libelle: string, actif: boolean) => (
  <div className="mb-2.5 flex items-center justify-between gap-3 rounded-xl border border-filet bg-page px-3.5 py-3 text-[15px]">
    {libelle}<span className={`relative h-6 w-10 shrink-0 rounded-full ${actif ? "bg-email" : "bg-filet"}`}><span className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-page ${actif ? "left-[19px]" : "left-[3px]"}`} /></span>
  </div>
);
const CHAPITRES = [
  { titre: "Encaisser", texte: "Chaque échéance est suivie, chaque virement rapproché du bon loyer. Vous voyez d'un coup d'œil qui a payé.",
    ecran: <><p className="mb-3 text-lg font-semibold">Loyers</p>{ligneLoyer("Camille D.", "650,00 €", "Payé", "text-[#0f7a3d]")}{ligneLoyer("Léa R.", "480,00 €", "Payé", "text-[#0f7a3d]")}{ligneLoyer("Sam P.", "720,00 €", "En retard", "text-[#b4281d]")}</> },
  { titre: "Documenter", texte: "Quittance, révision, relance, attestation pour la CAF : les documents se préparent à partir du bail, à vos couleurs.",
    ecran: <><p className="mb-3 text-lg font-semibold">Documents</p>
      <div className="rounded-lg border border-filet bg-page p-4 text-[13px] leading-relaxed shadow-[0_12px_24px_-16px_rgba(29,58,43,0.4)]"><b className="mb-1 block text-[15px]">Quittance de loyer</b>Reçu de Camille Durand, 700,00 €, novembre.<hr className="my-2 border-filet" />Loyer 650,00 €<br />Charges 50,00 €</div>
      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-filet bg-page px-3.5 py-3 text-[15px]"><span>Attestation CAF<span className="block text-[13px] text-zinc">Cerfa 10842, préremplie</span></span><span className="font-semibold text-email">Voir</span></div></> },
  { titre: "Automatiser", texte: "Avis d'échéance, quittances, alertes de retard, révision : vous choisissez ce qui part tout seul, et vous gardez la main.",
    ecran: <><p className="mb-3 text-lg font-semibold">Automatismes</p>{interrupteur("Avis d'échéance", true)}{interrupteur("Quittance dès le paiement", true)}{interrupteur("Alerte de retard", true)}{interrupteur("Révision du loyer", false)}</> },
];

const RELANCES = [
  { jour: "J+6", titre: "Rappel", texte: "Un courrier courtois : le loyer n'est pas arrivé." },
  { jour: "J+12", titre: "Deuxième rappel", texte: "Le même ton, avec le montant dû à ce jour." },
  { jour: "J+15", titre: "Troisième rappel", texte: "Plus ferme, avant la mise en demeure." },
  { jour: "J+30", titre: "Mise en demeure", texte: "Prête à poster en recommandé." },
];

const ET_AUSSI = [
  { titre: "Les charges", texte: "Les provisions sont comparées aux charges réelles : le solde à réclamer ou à rendre est calculé pour vous." },
  { titre: "Les travaux", texte: "Chaque intervention avec son prestataire, ses photos et ses factures. Votre locataire signale un problème depuis son espace." },
  { titre: "La déclaration de revenus", texte: "Un récapitulatif PDF des loyers et des dépenses de l'année, par logement." },
  { titre: "L'équipe", texte: "Invitez votre conjoint ou votre comptable avec un rôle précis, avec les offres payantes." },
  { titre: "L'assurance du locataire", texte: "Il doit justifier de son assurance habitation chaque année. Vous notez la fin de son attestation, vous voyez qui est à relancer, et avec les offres payantes la demande part toute seule." },
  { titre: "La rentabilité", texte: "Loyers, dépenses et crédit par logement : le cash-flow de chaque mois et le tableau d'amortissement de votre emprunt." },
  { titre: "Vos candidats", texte: "Pour chaque logement vacant, suivez vos candidats : visite prévue, dossier reçu, retenu ou refusé." },
  { titre: "Sur votre téléphone", texte: "Installez Quittancio sur l'écran d'accueil : il s'ouvre comme une application." },
];

const publics = (n: number) => [
  { titre: "Particuliers", texte: `Vous louez un ou plusieurs logements : tout est gratuit jusqu'à ${n} logement${n > 1 ? "s" : ""}, sans limite de durée. Au-delà, l'offre Plus prend le relais.` },
  { titre: "SCI et indivisions", texte: "Un compte au nom de la société ou de l'indivision, avec ses logements, ses locataires et ses documents." },
  { titre: "Vous gérez pour d'autres ?", texte: "Mandats, comptes rendus de gestion, espace en ligne pour chaque propriétaire : les agences ont une page dédiée.", lien: { href: "/pour-les-pros", texte: "Voir « Pour les pros »" } },
];

const eur = (c: number) => `${(c / 100).toFixed(2).replace(".", ",").replace(/,00$/, "")} €`;
const offres = (n: number, mini: number | null, maxi: number | null) => [
  { nom: "Gratuit", pour: "Particuliers et SCI", logements: `Jusqu'à ${n} logement${n > 1 ? "s" : ""}`, prix: "0 € à vie", accent: true },
  { nom: "Plus", pour: "Particuliers et SCI", logements: "Logements illimités, prix selon leur nombre", prix: mini !== null && maxi !== null ? `De ${eur(mini)} à ${eur(maxi)} par mois, TTC` : "Tarif à venir", accent: false },
];

export default async function Accueil() {
  const LOTS_GRATUITS = await lotsGratuits();
  const paliers = await paliersPlus();
  const FAQ = faq(LOTS_GRATUITS), PUBLICS = publics(LOTS_GRATUITS), OFFRES = offres(LOTS_GRATUITS, premierPrix(paliers), prixIllimite(paliers));
  const gratuit = `${LOTS_GRATUITS} logement${LOTS_GRATUITS > 1 ? "s" : ""}`;
  // La connexion directe à la banque n'est annoncée que si elle est ouverte à tous les clients (identifiants réglés ET restriction de l'agrégateur levée).
  const banqueConnectee = synchroDisponible() && ouverteAuPublic();
  // Une seule échelle de titres sur toute la page ; l'espace entre sections est le même partout.
  const h2 = "text-balance text-[30px] leading-[1.1] sm:text-[38px]";
  const section = "scroll-mt-8";
  const fenetre = "overflow-hidden rounded-xl border border-filet bg-page";

  return (
    <div className="space-y-20 pb-6 md:space-y-28">
      <JsonLd donnees={donneesSite()} />
      <JsonLd donnees={donneesLogiciel(LOTS_GRATUITS)} />
      <JsonLd donnees={donneesFaq(LOTS_GRATUITS)} />

      {/* Accroche : le suivi des loyers en direct, sur une grille légère. */}
      <section className="relative -mx-5 px-5 pb-2 pt-2 md:-mx-10 md:px-10">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-70"
          style={{ backgroundImage: "linear-gradient(var(--color-filet) 1px, transparent 1px), linear-gradient(90deg, var(--color-filet) 1px, transparent 1px)", backgroundSize: "44px 44px", maskImage: "radial-gradient(70% 80% at 72% 30%, #000 5%, transparent 75%)", WebkitMaskImage: "radial-gradient(70% 80% at 72% 30%, #000 5%, transparent 75%)" }} />
        <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-email-fonce">Logiciel de gestion locative pour les propriétaires</p>
            <div className="mt-3"><TitreVivant debut="Vos loyers se suivent" mot="tout seuls." /></div>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-zinc sm:text-xl">
              {NOM_PRODUIT} prépare les avis d'échéance, les quittances, la révision du loyer et les charges. Vous relisez, vous validez.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <LienBouton href="/inscription" className="reflet min-h-14! px-7! text-[17px]!">Créer mon compte gratuit</LienBouton>
              <LienBouton href="#fonctionnement" ton="discret">Voir comment ça marche</LienBouton>
            </div>
            <p className="mt-5 text-[15px] text-zinc">Gratuit jusqu'à {gratuit}, sans limite de durée. Aucune carte bancaire demandée.</p>
          </div>
          <div className="min-w-0"><LoyersEnDirect /></div>
        </div>
      </section>

      <section id="fonctionnement" className={section} aria-labelledby="t-temps">
        <h2 id="t-temps" className={h2}>Encaisser, documenter, automatiser</h2>
        <div className="mt-8"><Chapitres chapitres={CHAPITRES} /></div>
      </section>

      <section id="automatismes" className={section} aria-labelledby="t-auto">
        <h2 id="t-auto" className={h2}>Tout ce qu'un bailleur n'a plus à faire</h2>
        <p className="mt-3 max-w-2xl text-lg text-zinc">Du premier loyer à la reprise du logement, chaque tâche répétitive a son automatisme. Vous gardez la main : rien ne part sans que vous l'ayez choisi.</p>
        <div className="mt-8 grid gap-3 md:grid-cols-6">
          <TuileLumineuse className="md:col-span-4">
            <h3 className="text-lg font-semibold">Le 25 : la quittance et l'appel de loyer, dans un seul PDF</h3>
            <p className="mt-1 text-[15px] text-zinc">Chaque mois, votre locataire reçoit la quittance du mois qui s'achève et l'appel de loyer du mois suivant. S'il touche l'aide au logement (CAF ou MSA), son montant prévisionnel est déduit : il sait exactement ce qu'il aura à payer. Le dernier montant versé est gardé pour le mois d'après.</p>
            <dl className="mt-4 grid max-w-md grid-cols-[1fr_auto] gap-y-1.5 text-[15px]">
              <dt>Total de l'échéance</dt><dd className="chiffres text-right">700,00 €</dd>
              <dt>Aide CAF prévisionnelle</dt><dd className="chiffres text-right">− 250,00 €</dd>
              <dt className="border-t border-encre pt-1.5 font-semibold">À payer par le locataire</dt><dd className="chiffres border-t border-encre pt-1.5 text-right font-semibold">450,00 €</dd>
            </dl>
            <p className="mt-2 text-[12px] font-medium uppercase tracking-[0.08em] text-zinc">Exemple · offres Plus et Pro</p>
          </TuileLumineuse>
          <TuileLumineuse className="md:col-span-2">
            <h3 className="text-lg font-semibold">Banque</h3>
            <p className="mt-1 text-[15px] text-zinc">{banqueConnectee ? "Importez vos relevés, ou connectez votre banque avec une offre payante : chaque virement est rapproché du bon loyer." : "Importez vos relevés : chaque virement est rapproché du bon loyer. La connexion directe à votre banque arrive bientôt."}</p>
            <p className="mt-4 flex items-center gap-2 text-[15px] font-semibold"><span aria-hidden="true" className="pouls h-3 w-3 rounded-full bg-acquit" />{banqueConnectee ? "Lecture chaque nuit" : "Import de vos relevés"}</p>
          </TuileLumineuse>
          <TuileLumineuse className="md:col-span-3">
            <h3 className="text-lg font-semibold">Révision du loyer</h3>
            <p className="mt-1 text-[15px] text-zinc">Calculée avec l'indice officiel (IRL, ILC pour un local commercial) et refusée pour un logement classé F ou G. Avec les offres Plus et Pro, appliquée toute seule, lettre au locataire comprise.</p>
            <p className="chiffres mt-4 text-3xl font-bold tracking-tight">507,00 € <span className="text-xl font-normal text-zinc">→ 511,42 €</span></p>
            <p className="mt-1 text-[12px] font-medium uppercase tracking-[0.08em] text-zinc">Exemple</p>
          </TuileLumineuse>
          <TuileLumineuse className="md:col-span-3">
            <h3 className="text-lg font-semibold">Attestation pour la CAF</h3>
            <p className="mt-1 text-[15px] text-zinc">Le formulaire officiel de la CAF ou de la MSA (Cerfa 10842), prérempli à partir du bail. Vous le relisez, le signez et l'envoyez : elle n'est délivrée que sur votre demande.</p>
            <ul className="mt-4 space-y-1.5 text-[14px]">
              {["Bailleur et locataire", "Logement et loyer", "Locataire à jour de ses loyers", "Date et signature"].map((t, i) => <li key={t} className="coche-seq" style={{ animationDelay: `${i * 0.5}s` }}>{t}</li>)}
            </ul>
          </TuileLumineuse>
          <TuileLumineuse className="md:col-span-4">
            <h3 className="text-lg font-semibold">Reprise du logement</h3>
            <p className="mt-1 text-[15px] text-zinc">Vous reprenez le logement pour l'habiter : la lettre de congé et le planning à respecter, date par date, avec le préavis de six mois (trois en meublé).</p>
            <ol className="mt-5 grid grid-cols-5 gap-1 text-center text-[12px] text-zinc">
              {["Préparer", "Envoi conseillé", "Date limite", "Fin du bail", "Dépôt de garantie"].map((t, i) => (
                <li key={t} className="relative pt-5"><span aria-hidden="true" className={`absolute left-1/2 top-0 h-2.5 w-2.5 -translate-x-1/2 rounded-full ${i < 3 ? "bg-email" : "bg-filet"}`} />{t}</li>
              ))}
            </ol>
          </TuileLumineuse>
          <TuileLumineuse className="md:col-span-2">
            <h3 className="text-lg font-semibold">Alertes</h3>
            <p className="mt-1 text-[15px] text-zinc">« Votre locataire a payé », « un loyer est en retard » : un e-mail par nuit, sans ouvrir l'application.</p>
            <p className="mt-4 rounded-xl bg-lave px-4 py-3 text-[14px]">Paiement reçu <span className="text-zinc">· exemple</span></p>
          </TuileLumineuse>
        </div>
      </section>

      <section id="fonctions" className={`${section} space-y-16 md:space-y-24`} aria-label="Ce que fait Quittancio">
        {/* 1. Loyers et quittances */}
        <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className={h2}>Les loyers et les quittances</h2>
            <p className="mt-4 max-w-md text-lg text-zinc">Chaque échéance est suivie. Quand le loyer est encaissé, la quittance part. Un paiement partiel donne un reçu, pas une quittance.</p>
            <ul className="mt-6 max-w-md divide-y divide-filet border-y border-filet text-[16px]">
              <li className="py-3">L'avis d'échéance part avant la date</li>
              <li className="py-3">La quittance part dès que le loyer est soldé</li>
              <li className="py-3">Le locataire retrouve tout dans son espace</li>
            </ul>
          </div>
          <div aria-hidden="true" className={`${fenetre} relative p-6 sm:p-8`}>
            <span className="absolute right-5 top-5 -rotate-6 rounded-md border-2 border-acquit px-2.5 py-0.5 text-[13px] font-bold text-acquit">ACQUITTÉE</span>
            <p className="text-xl font-bold">Quittance de loyer</p>
            <p className="text-sm text-zinc">Novembre 2026, Appartement T2</p>
            <dl className="mt-6 grid grid-cols-[1fr_auto] gap-y-2.5 text-[16px]">
              <dt>Loyer</dt><dd className="chiffres text-right font-semibold">600,00 €</dd>
              <dt>Provision pour charges</dt><dd className="chiffres text-right font-semibold">50,00 €</dd>
              <dt className="mt-2 border-t-2 border-encre pt-3 text-lg font-bold">Total reçu</dt>
              <dd className="chiffres mt-2 border-t-2 border-encre pt-3 text-right text-lg font-bold">650,00 €</dd>
            </dl>
            <Signature className="ml-auto mt-3 w-36" />
          </div>
        </div>

        {/* 2. Impayés */}
        <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
          <div className="lg:order-2">
            <h2 className={h2}>Les impayés, sans courrier à écrire</h2>
            <p className="mt-4 max-w-md text-lg text-zinc">Les lettres de relance sont prêtes, à vos couleurs et avec vos mots. Elles partent à votre signal, ou toutes seules avec l'offre Plus. Les délais ci-contre sont ceux par défaut : vous les réglez à votre façon, par exemple dès le troisième jour.</p>
          </div>
          <ol aria-label="Les quatre relances" className={`${fenetre} divide-y divide-filet lg:order-1`}>
            {RELANCES.map((r) => (
              <li key={r.jour} className="grid grid-cols-[3.5rem_1fr] items-baseline gap-x-4 px-4 py-4 sm:grid-cols-[4rem_1fr] sm:px-6">
                <span className="chiffres text-lg font-bold">{r.jour}</span>
                <span><span className="block font-semibold">{r.titre}</span><span className="text-[15px] text-zinc">{r.texte}</span></span>
              </li>
            ))}
          </ol>
        </div>

        {/* 3. Banque et documents */}
        <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className={h2}>La banque et les documents</h2>
            <p className="mt-4 max-w-md text-lg text-zinc">{banqueConnectee ? "Importez vos relevés, ou connectez votre compte avec une offre payante : chaque virement est rapproché du bon loyer, y compris l'aide au logement (CAF ou MSA) versée à part." : "Importez vos relevés : chaque virement est rapproché du bon loyer, y compris l'aide au logement (CAF ou MSA) versée à part. La connexion directe à votre banque arrive bientôt."} Bail, état des lieux, factures et photos restent rangés par logement.</p>
          </div>
          <ul aria-label="Exemple de rapprochement bancaire" className={`${fenetre} divide-y divide-filet`}>
            <li className="px-4 py-4 sm:px-6">
              <div className="flex items-baseline justify-between gap-4"><span className="font-semibold">Virement H. Marty</span><span className="chiffres font-semibold">650,00 €</span></div>
              <p className="mt-1 text-[15px] text-zinc">Rapproché du loyer de novembre, Appartement T2</p>
            </li>
            <li className="px-4 py-4 sm:px-6">
              <div className="flex items-baseline justify-between gap-4"><span className="font-semibold">Virement SCI Horizon</span><span className="chiffres font-semibold">420,00 €</span></div>
              <p className="mt-1 text-[15px] text-zinc">À rapprocher : choisissez le loyer concerné</p>
            </li>
          </ul>
        </div>
      </section>

      <section className={section} aria-labelledby="t-aussi">
        <h2 id="t-aussi" className={h2}>Et aussi</h2>
        <dl className="mt-8 grid gap-x-14 border-t border-filet md:grid-cols-2">
          {ET_AUSSI.map((t) => (
            <div key={t.titre} className="border-b border-filet py-5">
              <dt className="text-lg font-semibold">{t.titre}</dt>
              <dd className="mt-1 max-w-lg text-zinc">{t.texte}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 max-w-2xl text-[16px] text-zinc">
          Le bail se rédige et se signe avec Signabail, l'état des lieux se fait avec Constatio : {NOM_PRODUIT} prend la suite, depuis la fiche du logement.
        </p>
      </section>

      <section id="pour-qui" className={section} aria-labelledby="t-qui">
        <h2 id="t-qui" className={h2}>Du premier logement à votre patrimoine</h2>
        <dl className="mt-8 grid gap-8 sm:grid-cols-3 sm:gap-10">
          {PUBLICS.map((p) => (
            <div key={p.titre} className="border-t border-filet pt-4">
              <dt className="text-xl font-semibold">{p.titre}</dt>
              <dd className="mt-2 text-zinc">{p.texte}{"lien" in p && p.lien && <> <Link href={p.lien.href} className="font-semibold text-email underline-offset-4 hover:underline">{p.lien.texte}</Link></>}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8 max-w-2xl text-[16px] text-zinc">
          <strong className="text-encre">Ce que {NOM_PRODUIT} n'est pas :</strong> un conseil fiscal ou juridique. L'outil prépare et calcule ; pour une situation particulière, l'avis d'un professionnel reste nécessaire.
        </p>
      </section>

      <section id="offres" className={section} aria-labelledby="t-offres">
        <h2 id="t-offres" className={h2}>Les offres</h2>
        <dl className="mt-8 grid gap-8 sm:grid-cols-2 sm:gap-10">
          {OFFRES.map((o) => (
            <div key={o.nom} className={`pt-4 ${o.accent ? "border-t-2 border-email" : "border-t border-filet"}`}>
              <dt className="text-2xl font-bold">{o.nom}</dt>
              <dd className="mt-1 text-zinc">{o.pour}</dd>
              <dd className="mt-4">{o.logements}</dd>
              <dd className="mt-1 text-xl font-semibold">{o.prix}</dd>
            </div>
          ))}
        </dl>
        {paliers.length > 0 && <div className="mt-8"><SimulateurPrix paliers={paliers} gratuits={LOTS_GRATUITS} /></div>}
        <p className="mt-8 text-[16px] text-zinc">Aucune carte bancaire n'est demandée à l'ouverture du compte. Vous êtes une agence ? Découvrez l'offre <Link href="/pour-les-pros" className="font-semibold text-email underline-offset-4 hover:underline">Pro Agence</Link>.</p>
      </section>

      <section id="questions" className={section} aria-labelledby="t-questions">
        <h2 id="t-questions" className={h2}>Questions fréquentes</h2>
        <div className="mt-6 divide-y divide-filet border-y border-filet">
          {FAQ.map((q) => (
            <details key={q.question} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-6 py-4">
                <h3 className="text-lg font-semibold sm:text-xl">{q.question}</h3>
                <span aria-hidden="true" className="shrink-0 text-2xl font-light leading-none text-zinc">
                  <span className="group-open:hidden">+</span><span className="hidden group-open:inline">−</span>
                </span>
              </summary>
              <p className="max-w-2xl pb-5 text-zinc">{q.reponse}</p>
            </details>
          ))}
        </div>
      </section>

      <section id="guides" className={section} aria-labelledby="t-guides">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="t-guides" className={h2}>Guides</h2>
          <LienBouton href="/guides" ton="discret">Tous les guides</LienBouton>
        </div>
        <ul className="mt-6 grid gap-x-14 border-t border-filet md:grid-cols-2">
          {GUIDES.map((g) => (
            <li key={g.slug} className="border-b border-filet py-5">
              <Link href={`/guides/${g.slug}`} className="text-lg font-semibold leading-snug underline-offset-4 hover:text-email hover:underline">{g.titre}</Link>
              <p className="mt-1 text-[16px] text-zinc">{g.description}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid items-center gap-6 border-t-2 border-encre pt-10 sm:grid-cols-[1fr_auto] sm:gap-12" aria-labelledby="t-fin">
        <div>
          <h2 id="t-fin" className={h2}>Ouvrez votre compte et ajoutez votre premier logement.</h2>
          <p className="mt-3 max-w-xl text-lg text-zinc">Gratuit jusqu'à {gratuit}, sans carte bancaire, sans engagement.</p>
        </div>
        <LienBouton href="/inscription" className="min-h-14! px-7! text-[17px]!">Créer mon compte gratuit</LienBouton>
      </section>
    </div>
  );
}
