import Link from "next/link";
import { JsonLd, donneesFaq, donneesLogiciel, donneesSite } from "@/components/donnees-structurees";
import { Etat, LienBouton, Partie, Plaque } from "@/components/ui";
import { FAQ } from "@/contenu/faq";
import { GUIDES } from "@/contenu/guides";
import { LOTS_GRATUITS } from "@/lib/offres";
import { NOM_PRODUIT } from "@/lib/produit";

// L'ouverture montre l'objet du produit : le registre d'un bailleur, deux logements, leurs plaques.
const REGISTRE = [
  { numero: "12", nom: "Appartement T2", adresse: "12 rue des Lilas, Lyon", etat: "Loyer de novembre reçu" },
  { numero: "4", nom: "Studio meublé", adresse: "4 place du Marché, Villeurbanne", etat: "Quittance envoyée" },
];

const ETAPES = [
  { titre: "Décrivez votre location", texte: "Le logement, le locataire, le loyer et les charges. Trois minutes suffisent pour la première." },
  { titre: "Quittancio prépare", texte: "Avis d'échéance, quittance, lettre de révision, régularisation des charges : chaque document est prêt à sa date." },
  { titre: "Vous validez", texte: "Vous relisez, vous envoyez. Rien ne part au nom du bailleur sans votre accord." },
];

const TACHES = [
  { titre: "Les loyers et les quittances", texte: "Chaque échéance est suivie. Le loyer encaissé, la quittance part ; un paiement partiel donne un reçu, pas une quittance." },
  { titre: "La révision annuelle", texte: "À la date prévue, le nouveau loyer est calculé avec l'indice de référence des loyers. La hausse est refusée pour un logement classé F ou G." },
  { titre: "Les charges", texte: "Les provisions versées sont comparées aux charges réelles ; le solde à réclamer ou à rendre est calculé pour vous." },
  { titre: "Le dépôt de garantie", texte: "Son montant est contrôlé à la création du bail, et l'échéance de restitution vous est rappelée au départ du locataire." },
  { titre: "Les échéances de l'année", texte: "Attestation d'assurance du locataire, entretien de la chaudière, fin de bail : le tableau de bord vous dit quoi faire, et quand." },
  { titre: "L'aide à la déclaration", texte: "Les loyers encaissés et les dépenses de l'année sont regroupés pour préparer votre déclaration de revenus fonciers." },
];

const PUBLICS = [
  { titre: "Particuliers", texte: `Un ou deux logements : tout est gratuit, sans limite de durée. Au-delà de ${LOTS_GRATUITS}, l'offre Plus prend le relais.` },
  { titre: "SCI et indivisions", texte: "Un compte au nom de la société ou de l'indivision. Plusieurs bailleurs et quotes-parts avec l'offre Plus." },
  { titre: "Agences", texte: "Logements sans limite, mandats et comptes rendus de gestion, espace à votre couleur, avec votre logo et vos mentions légales." },
];

const OFFRES = [
  { nom: "Gratuit", pour: "Particuliers et SCI", logements: `Jusqu'à ${LOTS_GRATUITS}`, prix: "0 € à vie" },
  { nom: "Plus", pour: "Particuliers et SCI", logements: "Sans limite", prix: "Tarif à venir" },
  { nom: "Pro Agence", pour: "Agences", logements: "Sans limite", prix: "Tarif à venir" },
];

export default function Accueil() {
  return (
    <div className="space-y-20">
      <JsonLd donnees={donneesSite()} />
      <JsonLd donnees={donneesLogiciel()} />
      <JsonLd donnees={donneesFaq()} />

      <section className="space-y-12">
        <div className="max-w-3xl">
          <h1 className="text-5xl sm:text-7xl">Tenez le registre de vos locations sans y passer vos soirées.</h1>
          <p className="mt-6 max-w-xl text-lg">
            {NOM_PRODUIT} est un logiciel de gestion locative en ligne. Loyers, quittances, révision annuelle, charges :
            l'outil prépare, vous validez. Gratuit pour {LOTS_GRATUITS} logements, sans limite de durée.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <LienBouton href="/inscription">Créer mon compte gratuit</LienBouton>
            <LienBouton href="/connexion" ton="discret">J'ai déjà un compte</LienBouton>
          </div>
        </div>
        <ul className="border-t-2 border-encre" aria-label="Exemple de registre">
          {REGISTRE.map((l) => (
            <li key={l.numero} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-filet py-4">
              <Plaque taille="g" numero={l.numero} />
              <div className="flex-1 basis-56">
                <p className="text-lg font-semibold">{l.nom}</p>
                <p className="text-zinc">{l.adresse}</p>
              </div>
              <Etat ton="ok">{l.etat}</Etat>
            </li>
          ))}
          <li className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-filet py-4">
            <Plaque taille="g" libre />
            <p className="flex-1 basis-56 text-zinc">Un troisième logement ? L'offre Plus prend le relais. Les agences disposent de l'offre Pro, sans limite.</p>
          </li>
        </ul>
      </section>

      <Partie titre="Trois temps, toujours les mêmes" id="fonctionnement">
        <ol className="grid gap-x-10 sm:grid-cols-3">
          {ETAPES.map((e, i) => (
            <li key={e.titre} className="border-b border-filet py-5 sm:border-b-0">
              <p className="etroit chiffres text-4xl text-email">{i + 1}</p>
              <h3 className="mt-2 text-lg font-semibold">{e.titre}</h3>
              <p className="mt-1 text-zinc">{e.texte}</p>
            </li>
          ))}
        </ol>
      </Partie>

      <Partie titre="Ce que Quittancio fait à votre place" id="fonctions">
        <dl className="grid gap-x-12 sm:grid-cols-2">
          {TACHES.map((t) => (
            <div key={t.titre} className="border-b border-filet py-5">
              <dt className="text-lg font-semibold">{t.titre}</dt>
              <dd className="mt-1 text-zinc">{t.texte}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 max-w-2xl text-[15px] text-zinc">
          Le bail se rédige et se signe avec Signabail, l'état des lieux se fait avec Constatio : Quittancio prend la suite, depuis la fiche du logement.
        </p>
      </Partie>

      <Partie titre="Du premier logement au portefeuille d'une agence" id="pour-qui">
        <dl>
          {PUBLICS.map((p) => (
            <div key={p.titre} className="grid gap-x-10 gap-y-1 border-b border-filet py-5 sm:grid-cols-[14rem_1fr]">
              <dt className="text-lg font-semibold">{p.titre}</dt>
              <dd className="max-w-2xl text-zinc">{p.texte}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 max-w-2xl text-[15px]">
          <strong>Ce que Quittancio n'est pas :</strong>{" "}
          <span className="text-zinc">un conseil fiscal ou juridique. L'outil prépare et calcule ; pour une situation particulière, l'avis d'un professionnel reste nécessaire.</span>
        </p>
      </Partie>

      <Partie titre="Les offres" id="offres">
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[32rem] border-collapse text-left">
            <caption className="sr-only">Offres de Quittancio</caption>
            <thead>
              <tr className="text-[15px] text-zinc">
                <th scope="col" className="border-b border-filet py-3 pr-4 font-normal">Offre</th>
                <th scope="col" className="border-b border-filet py-3 pr-4 font-normal">Pour qui</th>
                <th scope="col" className="border-b border-filet py-3 pr-4 font-normal">Logements</th>
                <th scope="col" className="border-b border-filet py-3 font-normal">Prix</th>
              </tr>
            </thead>
            <tbody>
              {OFFRES.map((o) => (
                <tr key={o.nom}>
                  <th scope="row" className="etroit border-b border-filet py-4 pr-4 text-2xl">{o.nom}</th>
                  <td className="border-b border-filet py-4 pr-4">{o.pour}</td>
                  <td className="border-b border-filet py-4 pr-4">{o.logements}</td>
                  <td className="border-b border-filet py-4 font-semibold">{o.prix}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-[15px] text-zinc">Aucune carte bancaire n'est demandée à l'ouverture du compte.</p>
      </Partie>

      <Partie titre="Questions fréquentes" id="questions">
        <div>
          {FAQ.map((q) => (
            <details key={q.question} className="group border-b border-filet">
              <summary className="flex cursor-pointer list-none items-baseline justify-between gap-6 py-4 text-lg font-semibold">
                <h3 className="text-lg font-semibold">{q.question}</h3>
                <span aria-hidden="true" className="text-2xl font-normal leading-none text-email group-open:hidden">+</span>
                <span aria-hidden="true" className="hidden text-2xl font-normal leading-none text-email group-open:inline">−</span>
              </summary>
              <p className="max-w-2xl pb-5 text-zinc">{q.reponse}</p>
            </details>
          ))}
        </div>
      </Partie>

      <Partie titre="Guides" id="guides" action={<LienBouton href="/guides" ton="discret">Tous les guides</LienBouton>}>
        <ul>
          {GUIDES.map((g) => (
            <li key={g.slug} className="border-b border-filet py-4">
              <Link href={`/guides/${g.slug}`} className="text-lg font-semibold underline-offset-4 hover:text-email hover:underline">{g.titre}</Link>
              <p className="max-w-2xl text-zinc">{g.description}</p>
            </li>
          ))}
        </ul>
      </Partie>

      <section className="border-t-2 border-encre pt-8">
        <h2 className="max-w-2xl text-4xl">Votre premier logement est en place dans trois minutes.</h2>
        <LienBouton href="/inscription" className="mt-6">Créer mon compte gratuit</LienBouton>
      </section>
    </div>
  );
}
