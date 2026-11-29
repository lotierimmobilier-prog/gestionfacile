import Link from "next/link";
import { JsonLd, donneesFaq, donneesLogiciel, donneesSite } from "@/components/donnees-structurees";
import { LienBouton, Signature } from "@/components/ui";
import { faq } from "@/contenu/faq";
import { GUIDES } from "@/contenu/guides";
import { lotsGratuits } from "@/lib/offre-gratuite";
import { NOM_PRODUIT } from "@/lib/produit";

// L'aperçu de l'accroche : le suivi des loyers d'une année. p = payé, r = en retard, a = en attente, . = à venir.
const SUIVI = [
  { nom: "Appartement T2", adresse: "12 rue des Lilas, Lyon", mois: "ppppppppppa." },
  { nom: "Studio meublé", adresse: "4 place du Marché, Villeurbanne", mois: "pppppppppr.." },
  { nom: "Garage n° 4", adresse: "3 rue de la Paix, Lyon", mois: "ppppppppppp." },
];
const MOIS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MOIS_LONGS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const ETAT: Record<string, { classe: string; nom: string }> = {
  p: { classe: "bg-acquit", nom: "payé" }, r: { classe: "bg-tampon", nom: "en retard" }, a: { classe: "bg-[#e3a008]", nom: "en attente" }, ".": { classe: "bg-filet", nom: "à venir" },
};
/** « janvier à octobre : payé ; novembre : en attente » : la lecture du suivi pour qui ne voit pas les couleurs. */
function lecture(mois: string) {
  const parts: string[] = [];
  let debut = 0;
  for (let i = 1; i <= mois.length; i++) {
    if (i === mois.length || mois[i] !== mois[debut]) {
      parts.push(`${i - debut > 1 ? `${MOIS_LONGS[debut]} à ${MOIS_LONGS[i - 1]}` : MOIS_LONGS[debut]} : ${ETAT[mois[debut]].nom}`);
      debut = i;
    }
  }
  return parts.join(" ; ");
}

const ETAPES = [
  { titre: "Décrivez votre location", texte: "Le logement, le locataire, le loyer et les charges. Trois minutes suffisent pour la première." },
  { titre: "Quittancio prépare", texte: "Avis d'échéance, quittance, lettre de révision, régularisation des charges : chaque document est prêt à sa date." },
  { titre: "Vous validez", texte: "Vous relisez, vous envoyez. Rien ne part au nom du bailleur sans votre accord." },
];

const RELANCES = [
  { jour: "J+6", titre: "Rappel", texte: "Un courrier courtois : le loyer n'est pas arrivé." },
  { jour: "J+12", titre: "Deuxième rappel", texte: "Le même ton, avec le montant dû à ce jour." },
  { jour: "J+15", titre: "Troisième rappel", texte: "Plus ferme, avant la mise en demeure." },
  { jour: "J+30", titre: "Mise en demeure", texte: "Prête à poster en recommandé." },
];

const ET_AUSSI = [
  { titre: "La révision du loyer", texte: "Calculée avec l'indice officiel (IRL, ILC pour un local commercial) et refusée pour un logement classé F ou G." },
  { titre: "Les charges", texte: "Les provisions sont comparées aux charges réelles : le solde à réclamer ou à rendre est calculé pour vous." },
  { titre: "Les travaux", texte: "Chaque intervention avec son prestataire, ses photos et ses factures. Votre locataire signale un problème depuis son espace." },
  { titre: "La déclaration de revenus", texte: "Un récapitulatif PDF des loyers et des dépenses de l'année, par logement." },
  { titre: "L'équipe", texte: "Invitez votre conjoint ou votre comptable avec un rôle précis, avec les offres payantes." },
  { titre: "Sur votre téléphone", texte: "Installez Quittancio sur l'écran d'accueil : il s'ouvre comme une application." },
];

const publics = (n: number) => [
  { titre: "Particuliers", texte: `Jusqu'à ${n} logement${n > 1 ? "s" : ""} : tout est gratuit, sans limite de durée. Au-delà, l'offre Plus prend le relais.` },
  { titre: "SCI et indivisions", texte: "Un compte au nom de la société ou de l'indivision, avec ses logements, ses locataires et ses documents." },
  { titre: "Agences", texte: "Logements sans limite, mandats, comptes rendus de gestion, espace en ligne pour chaque propriétaire, avec votre logo et vos mentions légales." },
];

const offres = (n: number) => [
  { nom: "Gratuit", pour: "Particuliers et SCI", logements: `Jusqu'à ${n} logement${n > 1 ? "s" : ""}`, prix: "0 € à vie", accent: true },
  { nom: "Plus", pour: "Particuliers et SCI", logements: "Sans limite", prix: "Tarif à venir", accent: false },
  { nom: "Pro Agence", pour: "Agences", logements: "Sans limite", prix: "Tarif à venir", accent: false },
];

export default async function Accueil() {
  const LOTS_GRATUITS = await lotsGratuits();
  const FAQ = faq(LOTS_GRATUITS), PUBLICS = publics(LOTS_GRATUITS), OFFRES = offres(LOTS_GRATUITS);
  const gratuit = `${LOTS_GRATUITS} logement${LOTS_GRATUITS > 1 ? "s" : ""}`;
  // Une seule échelle de titres sur toute la page ; l'espace entre sections est le même partout.
  const h2 = "text-balance text-[30px] leading-[1.1] sm:text-[38px]";
  const section = "scroll-mt-8";
  const fenetre = "overflow-hidden rounded-xl border border-filet bg-page";

  return (
    <div className="space-y-20 pb-6 md:space-y-28">
      <JsonLd donnees={donneesSite()} />
      <JsonLd donnees={donneesLogiciel(LOTS_GRATUITS)} />
      <JsonLd donnees={donneesFaq(LOTS_GRATUITS)} />

      {/* Accroche : ce que le bailleur voit chaque jour, à sa taille réelle. */}
      <section className="grid items-center gap-10 pt-2 lg:grid-cols-[1fr_1.05fr] lg:gap-16">
        <div>
          <h1 className="text-balance text-[40px] leading-[1.04] sm:text-[56px]">Vos loyers suivis, vos quittances envoyées, sans y penser.</h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-zinc sm:text-xl">
            {NOM_PRODUIT} prépare les avis d'échéance, les quittances, la révision du loyer et les charges. Vous relisez, vous validez.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <LienBouton href="/inscription" className="min-h-14! px-7! text-[17px]!">Créer mon compte gratuit</LienBouton>
            <LienBouton href="#fonctionnement" ton="discret">Voir comment ça marche</LienBouton>
          </div>
          <p className="mt-5 text-[15px] text-zinc">Gratuit jusqu'à {gratuit}, sans limite de durée. Aucune carte bancaire demandée.</p>
        </div>

        <div className={fenetre}>
          <div className="flex items-center justify-between border-b border-filet px-4 py-3 sm:px-5">
            <p className="text-[15px] font-semibold">Loyers 2026</p>
            <p className="text-sm text-zinc">Aperçu</p>
          </div>
          <ul className="divide-y divide-filet px-4 sm:px-5">
            {SUIVI.map((l) => (
              <li key={l.nom} className="py-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <p className="font-semibold">{l.nom}</p>
                  <p className="text-[13px] text-zinc">{l.adresse}</p>
                </div>
                <div role="img" aria-label={lecture(l.mois)} className="mt-2.5">
                  <div className="grid grid-cols-12 gap-1">
                    {[...l.mois].map((x, i) => <span key={i} className={`h-2.5 rounded-sm ${ETAT[x].classe}`} />)}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div aria-hidden="true" className="grid grid-cols-12 gap-1 px-4 pb-3 pt-1 text-center text-[11px] font-medium text-zinc sm:px-5">
            {MOIS.map((m, i) => <span key={i}>{m}</span>)}
          </div>
          <div className="border-t border-filet bg-lave px-4 py-4 sm:px-5">
            <p className="text-[15px] font-semibold">À faire</p>
            <ul className="mt-2 space-y-3 text-[15px]">
              <li className="flex items-start justify-between gap-4"><span>Studio meublé : loyer d'octobre en retard<span className="block text-sm text-zinc">Relance prête à envoyer</span></span><span className="shrink-0 font-semibold text-email">Voir</span></li>
              <li className="flex items-start justify-between gap-4"><span>Appartement T2 : révision au 1er décembre<span className="chiffres block text-sm text-zinc">507,00 € → 511,42 €</span></span><span className="shrink-0 font-semibold text-email">Valider</span></li>
            </ul>
          </div>
        </div>
      </section>

      <section id="fonctionnement" className={section} aria-labelledby="t-temps">
        <h2 id="t-temps" className={h2}>Trois temps, toujours les mêmes</h2>
        <ol className="mt-8 grid gap-8 sm:grid-cols-3 sm:gap-10">
          {ETAPES.map((e, i) => (
            <li key={e.titre} className="border-t-2 border-encre pt-4">
              <p className="chiffres text-[15px] font-semibold text-zinc">Étape {i + 1}</p>
              <h3 className="mt-1 text-xl font-semibold">{e.titre}</h3>
              <p className="mt-2 text-zinc">{e.texte}</p>
            </li>
          ))}
        </ol>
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
            <p className="mt-4 max-w-md text-lg text-zinc">Les lettres de relance sont prêtes, à vos couleurs et avec vos mots. Elles partent à votre signal, ou toutes seules avec l'offre Plus.</p>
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
            <p className="mt-4 max-w-md text-lg text-zinc">Importez vos relevés, ou connectez votre compte avec une offre payante : chaque virement est rapproché du bon loyer. Bail, état des lieux, factures et photos restent rangés par logement.</p>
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
        <h2 id="t-qui" className={h2}>Du premier logement au portefeuille d'une agence</h2>
        <dl className="mt-8 grid gap-8 sm:grid-cols-3 sm:gap-10">
          {PUBLICS.map((p) => (
            <div key={p.titre} className="border-t border-filet pt-4">
              <dt className="text-xl font-semibold">{p.titre}</dt>
              <dd className="mt-2 text-zinc">{p.texte}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8 max-w-2xl text-[16px] text-zinc">
          <strong className="text-encre">Ce que {NOM_PRODUIT} n'est pas :</strong> un conseil fiscal ou juridique. L'outil prépare et calcule ; pour une situation particulière, l'avis d'un professionnel reste nécessaire.
        </p>
      </section>

      <section id="offres" className={section} aria-labelledby="t-offres">
        <h2 id="t-offres" className={h2}>Les offres</h2>
        <dl className="mt-8 grid gap-8 sm:grid-cols-3 sm:gap-10">
          {OFFRES.map((o) => (
            <div key={o.nom} className={`pt-4 ${o.accent ? "border-t-2 border-email" : "border-t border-filet"}`}>
              <dt className="text-2xl font-bold">{o.nom}</dt>
              <dd className="mt-1 text-zinc">{o.pour}</dd>
              <dd className="mt-4">{o.logements}</dd>
              <dd className="mt-1 text-xl font-semibold">{o.prix}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8 text-[16px] text-zinc">Aucune carte bancaire n'est demandée à l'ouverture du compte.</p>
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
