import Link from "next/link";
import { BellRing, Calculator, Check, ClipboardCheck, FolderOpen, Hammer, Landmark, Receipt, Smartphone, TrendingUp, Users, type LucideIcon } from "lucide-react";
import { JsonLd, donneesFaq, donneesLogiciel, donneesSite } from "@/components/donnees-structurees";
import { Carte, LienBouton, Signature } from "@/components/ui";
import { faq } from "@/contenu/faq";
import { GUIDES } from "@/contenu/guides";
import { lotsGratuits } from "@/lib/offre-gratuite";
import { NOM_PRODUIT } from "@/lib/produit";

// Illustration de l'ouverture : le suivi des loyers d'une année. p = payé, r = en retard, a = en attente.
const SUIVI = [
  { nom: "Appartement T2", adresse: "12 rue des Lilas, Lyon", mois: "ppppppppppp." },
  { nom: "Studio meublé", adresse: "4 place du Marché, Villeurbanne", mois: "pppppppppr.." },
  { nom: "Garage n° 4", adresse: "3 rue de la Paix, Lyon", mois: "ppppppppppa." },
];
const MOIS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const POINT: Record<string, { classe: string; nom: string }> = {
  p: { classe: "bg-acquit", nom: "payé" }, r: { classe: "bg-tampon", nom: "en retard" },
  a: { classe: "bg-[#e3a008]", nom: "en attente" }, ".": { classe: "bg-filet", nom: "à venir" },
};
const EXEMPLES = [
  { titre: "Studio meublé : loyer d'octobre en retard", detail: "Relance prête à envoyer", action: "Voir la relance" },
  { titre: "Appartement T2 : révision du loyer au 1er décembre", detail: "507,00 € → 511,42 €", action: "Valider" },
];

const ETAPES = [
  { titre: "Décrivez votre location", texte: "Le logement, le locataire, le loyer et les charges. Trois minutes suffisent pour la première." },
  { titre: "Quittancio prépare", texte: "Avis d'échéance, quittance, lettre de révision, régularisation des charges : chaque document est prêt à sa date." },
  { titre: "Vous validez", texte: "Vous relisez, vous envoyez. Rien ne part au nom du bailleur sans votre accord." },
];

const TACHES: { titre: string; texte: string; Icone: LucideIcon }[] = [
  { titre: "Les loyers et les quittances", Icone: Receipt, texte: "Chaque échéance est suivie. Le loyer encaissé, la quittance part ; un paiement partiel donne un reçu, pas une quittance." },
  { titre: "La révision annuelle", Icone: TrendingUp, texte: "À la date prévue, le nouveau loyer est calculé avec l'indice de référence des loyers (IRL ; ILC pour un local commercial). La hausse est refusée pour un logement classé F ou G." },
  { titre: "Les charges", Icone: Calculator, texte: "Les provisions versées sont comparées aux charges réelles ; le solde à réclamer ou à rendre est calculé pour vous." },
  { titre: "Les relances d'impayés", Icone: BellRing, texte: "Rappel à six jours, puis à douze et à quinze, mise en demeure à trente : les lettres sont prêtes, à vos couleurs et avec vos mots." },
  { titre: "La banque", Icone: Landmark, texte: "Importez vos relevés, ou connectez votre compte avec les offres payantes : les virements reçus sont rapprochés de vos loyers." },
  { titre: "Les documents", Icone: FolderOpen, texte: "Bail, état des lieux, diagnostics, factures, photos : rangés par logement, et partagés avec le locataire d'un clic." },
  { titre: "Les travaux", Icone: Hammer, texte: "Chaque intervention avec son prestataire, sa date, son coût, ses photos et ses factures, et un carnet d'adresses pour les retrouver." },
  { titre: "L'aide à la déclaration", Icone: ClipboardCheck, texte: "Les loyers encaissés et les dépenses de l'année sont regroupés dans un récapitulatif PDF pour préparer votre déclaration de revenus fonciers." },
  { titre: "L'équipe et le locataire", Icone: Users, texte: "Invitez votre conjoint ou votre comptable avec les offres payantes. Votre locataire a son propre espace pour payer et retrouver ses quittances." },
];

const PUIS_JE = [
  "gérer vos logements, vos locataires et vos locations",
  "créer des quittances et les envoyer par e-mail, automatiquement avec l'offre Plus",
  "réviser les loyers avec l'indice officiel",
  "gérer les impayés et envoyer les relances",
  "régulariser les charges locatives",
  "suivre vos dépenses et vos revenus",
  "importer vos relevés bancaires, ou connecter votre compte avec les offres payantes",
  "archiver vos documents et vos photos, et les partager avec le locataire",
  "donner un espace en ligne à votre locataire",
  "suivre les travaux et garder le carnet d'adresses de vos prestataires",
  "préparer votre déclaration de revenus fonciers",
  "gérer plusieurs bailleurs et des SCI avec l'offre Plus",
  "inviter un collaborateur avec un rôle précis, avec les offres payantes",
  "faire signer vos baux et faire vos états des lieux avec nos partenaires Signabail et Constatio",
  "personnaliser vos documents avec votre logo et votre couleur, avec les offres payantes",
  "installer l'application sur l'écran d'accueil de votre téléphone",
];

const publics = (n: number) => [
  { titre: "Particuliers", texte: `Jusqu'à ${n} logement${n > 1 ? "s" : ""} : tout est gratuit, sans limite de durée. Au-delà, l'offre Plus prend le relais.` },
  { titre: "SCI et indivisions", texte: "Un compte au nom de la société ou de l'indivision. Plusieurs bailleurs et quotes-parts avec l'offre Plus." },
  { titre: "Agences", texte: "Logements sans limite, mandats et comptes rendus de gestion, espace à votre couleur, avec votre logo et vos mentions légales." },
];

const offres = (n: number) => [
  { nom: "Gratuit", pour: "Particuliers et SCI", logements: `Jusqu'à ${n}`, prix: "0 € à vie" },
  { nom: "Plus", pour: "Particuliers et SCI", logements: "Sans limite", prix: "Tarif à venir" },
  { nom: "Pro Agence", pour: "Agences", logements: "Sans limite", prix: "Tarif à venir" },
];

export default async function Accueil() {
  const LOTS_GRATUITS = await lotsGratuits();
  const FAQ = faq(LOTS_GRATUITS), PUBLICS = publics(LOTS_GRATUITS), OFFRES = offres(LOTS_GRATUITS);
  const titreSection = "text-[32px] sm:text-[38px]";
  const bloc = "rounded-[28px] bg-lave px-5 py-9 sm:px-10 sm:py-11";
  return (
    <div className="space-y-12 md:space-y-16">
      <JsonLd donnees={donneesSite()} />
      <JsonLd donnees={donneesLogiciel(LOTS_GRATUITS)} />
      <JsonLd donnees={donneesFaq(LOTS_GRATUITS)} />

      <section className="grid items-center gap-12 pb-4 pt-2 lg:grid-cols-[1.05fr_.95fr]">
        <div>
          <h1 className="text-[44px] sm:text-[62px]">Vos loyers suivis, vos quittances envoyées, <span className="text-email">sans y penser.</span></h1>
          <Signature className="-ml-2 mt-1 w-64 sm:w-80" />
          <p className="mt-5 max-w-xl text-xl leading-normal text-zinc">
            {NOM_PRODUIT} est un logiciel de gestion locative en ligne. Il prépare les avis d'échéance, les quittances,
            la révision annuelle et les charges ; vous validez. Gratuit jusqu'à {LOTS_GRATUITS} logement{LOTS_GRATUITS > 1 ? "s" : ""}, sans limite de durée.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <LienBouton href="/inscription" className="min-h-14! px-7! text-[17px]!">Créer mon compte gratuit</LienBouton>
            <LienBouton href="#fonctionnement" ton="discret">Voir comment ça marche</LienBouton>
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[15px] font-medium">
            {[`Gratuit jusqu'à ${LOTS_GRATUITS} logement${LOTS_GRATUITS > 1 ? "s" : ""}`, "Sans carte bancaire", "Prêt en quelques minutes"].map((t) => (
              <li key={t} className="flex items-center gap-2"><span className="flex h-6 w-6 items-center justify-center rounded-md bg-email-pale text-email"><Check className="h-4 w-4" aria-hidden="true" /></span>{t}</li>
            ))}
          </ul>
        </div>
        <div aria-hidden="true" className="relative mx-auto w-full max-w-md rotate-[1.5deg] rounded-[22px] bg-page p-8 shadow-[0_30px_70px_-20px_rgba(1,19,49,.28),0_0_0_1px_var(--color-filet)]">
          <span className="absolute right-6 top-6 -rotate-[8deg] rounded-lg border-[2.5px] border-acquit px-3 py-1 text-sm font-bold tracking-wide text-acquit">ACQUITTÉE</span>
          <p className="text-[22px] font-bold">Quittance de loyer</p>
          <p className="text-sm text-zinc">Novembre 2026, Appartement T2</p>
          <dl className="mt-6 grid grid-cols-[1fr_auto] gap-y-2.5">
            <dt>Loyer</dt><dd className="chiffres text-right font-semibold">600,00 €</dd>
            <dt>Provision pour charges</dt><dd className="chiffres text-right font-semibold">50,00 €</dd>
            <dt className="mt-2 border-t-2 border-encre pt-3 text-xl font-bold">Total reçu</dt>
            <dd className="chiffres mt-2 border-t-2 border-encre pt-3 text-right text-xl font-bold">650,00 €</dd>
          </dl>
          <Signature className="ml-auto mt-3 w-44" />
        </div>
      </section>

      <section className="px-1" aria-labelledby="t-pourquoi">
        <h2 id="t-pourquoi" className={titreSection}>Pourquoi gérer vous-même vos locations ?</h2>
        <p className="mt-3 max-w-3xl text-lg text-zinc">
          Parce que personne ne prendra autant soin de votre bien que vous, et que ce qui est long et répétitif peut être confié à un logiciel :
          vous gardez la main et les économies, l'outil garde le calendrier.
        </p>
        <ul className="mt-6 grid gap-5 sm:grid-cols-3">
          {[
            { t: "Pas de frais de gestion", x: "Vous ne payez pas un pourcentage de vos loyers : Quittancio est gratuit jusqu'à " + LOTS_GRATUITS + " logement" + (LOTS_GRATUITS > 1 ? "s" : "") + "." },
            { t: "Vous gardez le contrôle", x: "Chaque document est prêt, vous le relisez, vous le validez. Rien ne part sans votre accord." },
            { t: "Moins d'oublis", x: "Révision, relances, charges, dépôt de garantie : les échéances vous sont rappelées à la bonne date." },
          ].map((p) => (
            <li key={p.t}><h3 className="text-xl font-semibold">{p.t}</h3><p className="mt-1 text-zinc">{p.x}</p></li>
          ))}
        </ul>
      </section>

      <section className={bloc} aria-labelledby="t-tableau">
        <h2 id="t-tableau" className={titreSection}>Votre tableau de bord vous dit quoi faire</h2>
        <p className="mt-2 text-lg text-zinc">Un coup d'œil suffit : qui a payé, et ce qui attend votre validation.</p>
        <div className="mt-7 grid gap-6 lg:grid-cols-[1.25fr_1fr]">
          <Carte>
            <p className="text-[15px] font-semibold text-email">Loyers 2026</p>
            <div className="relative overflow-x-auto">
              <table className="mt-2 w-full min-w-[30rem] border-collapse">
                <caption className="sr-only">Exemple de suivi des loyers sur une année</caption>
                <thead><tr><th />{MOIS.map((m, i) => <th key={i} scope="col" className="pb-1 text-xs font-semibold text-zinc">{m}</th>)}</tr></thead>
                <tbody>
                  {SUIVI.map((l) => (
                    <tr key={l.nom}>
                      <th scope="row" className="py-2.5 pr-3 text-left"><span className="block text-[15px] font-semibold">{l.nom}</span><span className="text-[13px] font-normal text-zinc">{l.adresse}</span></th>
                      {[...l.mois].map((x, i) => (
                        <td key={i} className="text-center"><span className={`inline-block h-3.5 w-3.5 rounded-full ${POINT[x].classe}`}><span className="sr-only">{POINT[x].nom}</span></span></td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Carte>
          <Carte>
            <p className="text-[15px] font-semibold text-email">À faire</p>
            <ul className="mt-1 divide-y divide-filet">
              {EXEMPLES.map((e) => (
                <li key={e.titre} className="flex items-center justify-between gap-4 py-3.5 last:pb-0">
                  <p><span className="block font-semibold leading-snug">{e.titre}</span><span className="chiffres text-sm text-zinc">{e.detail}</span></p>
                  <span className="shrink-0 rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email">{e.action}</span>
                </li>
              ))}
            </ul>
          </Carte>
        </div>
      </section>

      <section id="fonctionnement" className="scroll-mt-8 px-1" aria-labelledby="t-temps">
        <h2 id="t-temps" className={titreSection}>Trois temps, toujours les mêmes</h2>
        <ol className="mt-7 grid gap-6 sm:grid-cols-3">
          {ETAPES.map((e, i) => (
            <li key={e.titre}>
              <p className="degrade chiffres flex h-12 w-12 items-center justify-center rounded-full text-xl font-bold text-white">{i + 1}</p>
              <h3 className="mt-4 text-xl font-semibold">{e.titre}</h3>
              <p className="mt-1 text-zinc">{e.texte}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="fonctions" className={`scroll-mt-8 ${bloc}`} aria-labelledby="t-fonctions">
        <h2 id="t-fonctions" className={titreSection}>Ce que Quittancio fait à votre place</h2>
        <dl className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {TACHES.map((t) => (
            <Carte key={t.titre}>
              <dt className="flex items-center gap-3 text-lg font-semibold">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-email-pale text-email"><t.Icone className="h-5 w-5" aria-hidden="true" /></span>{t.titre}
              </dt>
              <dd className="mt-3 text-[16px] text-zinc">{t.texte}</dd>
            </Carte>
          ))}
        </dl>
        <p className="mt-6 max-w-2xl text-[16px] text-zinc">
          Le bail se rédige et se signe avec Signabail, l'état des lieux se fait avec Constatio : Quittancio prend la suite, depuis la fiche du logement.
        </p>
      </section>

      <section className="px-1" aria-labelledby="t-puisje">
        <h2 id="t-puisje" className={titreSection}>Avec {NOM_PRODUIT}, puis-je… ?</h2>
        <p className="mt-3 max-w-2xl text-lg text-zinc">Simple à utiliser, et plus complet qu'il n'y paraît. Oui, vous pouvez :</p>
        <ul className="mt-6 grid gap-x-10 sm:grid-cols-2">
          {PUIS_JE.map((t) => (
            <li key={t} className="flex items-start gap-3 border-b border-filet py-3.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-email-pale text-email"><Check className="h-4 w-4" aria-hidden="true" /></span>
              <span className="text-[17px]"><span className="sr-only">Oui, vous pouvez </span>{t}</span>
            </li>
          ))}
        </ul>
      </section>

      <section id="pour-qui" className="scroll-mt-8 px-1" aria-labelledby="t-qui">
        <h2 id="t-qui" className={titreSection}>Du premier logement au portefeuille d'une agence</h2>
        <dl className="mt-5 divide-y divide-filet">
          {PUBLICS.map((p) => (
            <div key={p.titre} className="grid gap-x-10 gap-y-1 py-5 sm:grid-cols-[14rem_1fr]">
              <dt className="text-xl font-semibold">{p.titre}</dt>
              <dd className="max-w-2xl text-zinc">{p.texte}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 max-w-2xl text-[16px]">
          <strong>Ce que Quittancio n'est pas :</strong>{" "}
          <span className="text-zinc">un conseil fiscal ou juridique. L'outil prépare et calcule ; pour une situation particulière, l'avis d'un professionnel reste nécessaire.</span>
        </p>
      </section>

      <section id="offres" className={`scroll-mt-8 ${bloc}`} aria-labelledby="t-offres">
        <h2 id="t-offres" className={titreSection}>Les offres</h2>
        <Carte className="relative mt-7 overflow-x-auto">
          <table className="w-full min-w-[32rem] border-collapse text-left">
            <caption className="sr-only">Offres de Quittancio</caption>
            <thead>
              <tr className="text-[15px] text-zinc">
                <th scope="col" className="pb-3 pr-4 font-medium">Offre</th>
                <th scope="col" className="pb-3 pr-4 font-medium">Pour qui</th>
                <th scope="col" className="pb-3 pr-4 font-medium">Logements</th>
                <th scope="col" className="pb-3 font-medium">Prix</th>
              </tr>
            </thead>
            <tbody>
              {OFFRES.map((o) => (
                <tr key={o.nom} className="border-t border-filet">
                  <th scope="row" className="py-4 pr-4 text-2xl font-bold">{o.nom}</th>
                  <td className="py-4 pr-4">{o.pour}</td>
                  <td className="py-4 pr-4">{o.logements}</td>
                  <td className="py-4 font-semibold">{o.prix}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Carte>
        <p className="mt-4 text-[16px] text-zinc">Aucune carte bancaire n'est demandée à l'ouverture du compte.</p>
      </section>

      <section className="degrade rounded-[28px] px-6 py-12 text-center text-white sm:px-10 sm:py-14" aria-labelledby="t-fin">
        <Smartphone className="mx-auto h-9 w-9 opacity-90" aria-hidden="true" />
        <h2 id="t-fin" className="mt-4 text-[32px] sm:text-[40px]">Prêt à ne plus y penser ?</h2>
        <p className="mx-auto mt-3 max-w-xl text-lg opacity-95">Ouvrez votre compte en quelques minutes, ajoutez votre premier logement, et laissez {NOM_PRODUIT} préparer le reste.</p>
        <Link href="/inscription" className="mt-7 inline-flex min-h-14 items-center rounded-full bg-white px-8 text-[17px] font-semibold text-encre hover:bg-lave">Créer mon compte gratuit</Link>
        <p className="mt-4 text-[15px] opacity-90">Gratuit jusqu'à {LOTS_GRATUITS} logement{LOTS_GRATUITS > 1 ? "s" : ""}, sans carte bancaire, sans engagement.</p>
      </section>

      <section id="questions" className="scroll-mt-8 px-1" aria-labelledby="t-questions">
        <h2 id="t-questions" className={titreSection}>Questions fréquentes</h2>
        <div className="mt-5 divide-y divide-filet">
          {FAQ.map((q) => (
            <details key={q.question} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4">
                <h3 className="text-xl font-semibold">{q.question}</h3>
                <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-email-pale text-xl leading-none text-email">
                  <span className="group-open:hidden">+</span><span className="hidden group-open:inline">−</span>
                </span>
              </summary>
              <p className="max-w-2xl pb-5 text-zinc">{q.reponse}</p>
            </details>
          ))}
        </div>
      </section>

      <section id="guides" className={`scroll-mt-8 ${bloc}`} aria-labelledby="t-guides">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="t-guides" className={titreSection}>Guides</h2>
          <LienBouton href="/guides" ton="discret">Tous les guides</LienBouton>
        </div>
        <ul className="mt-7 grid gap-5 sm:grid-cols-2">
          {GUIDES.map((g) => (
            <li key={g.slug}>
              <Carte className="h-full">
                <Link href={`/guides/${g.slug}`} className="text-xl font-semibold leading-snug underline-offset-4 hover:text-email hover:underline">{g.titre}</Link>
                <p className="mt-2 text-[16px] text-zinc">{g.description}</p>
              </Carte>
            </li>
          ))}
        </ul>
      </section>

      <section className="degrade rounded-[28px] px-6 py-12 text-center text-white sm:px-10">
        <h2 className="mx-auto max-w-2xl text-[34px] sm:text-[42px]">Votre premier logement est en place dans trois minutes.</h2>
        <Link href="/inscription" className="mt-7 inline-flex min-h-14 items-center rounded-full bg-page px-8 text-[17px] font-semibold text-encre hover:bg-email-pale">Créer mon compte gratuit</Link>
      </section>
    </div>
  );
}
