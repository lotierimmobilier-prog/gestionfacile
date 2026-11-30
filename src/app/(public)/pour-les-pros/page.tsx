import { JsonLd, donneesFil } from "@/components/donnees-structurees";
import { SimulateurPrix } from "@/components/accueil/simulateur-prix";
import { LienBouton } from "@/components/ui";
import { optionsPro, paliersPro } from "@/lib/tarifs-serveur";
import { NOM_PRODUIT } from "@/lib/produit";

export const metadata = {
  title: "Logiciel de gestion locative pour les agences",
  description: "Mandats, comptes rendus de gestion, espace en ligne pour chaque propriétaire, banque, garantie des loyers impayés, votre logo et vos mentions légales : l'offre Pro Agence de Quittancio.",
  alternates: { canonical: "/pour-les-pros" },
};

// Les options poussées de l'offre Pro Agence. Chaque ligne décrit une fonction qui existe dans le produit ; rien n'est promis qui ne soit livré.
const OPTIONS = [
  { titre: "Mandats", texte: "Un mandat par propriétaire, numéroté à la suite, avec ses dates et ses honoraires. Chaque logement est rattaché à son mandat : le propriétaire du logement figure comme bailleur sur ses quittances, ses avis et ses courriers, pas votre agence.",
    points: ["Numéro d'ordre continu, jamais réutilisé", "Taux d'honoraires et TVA par mandat", "Un compte, plusieurs propriétaires"] },
  { titre: "Comptes rendus de gestion", texte: "Pour chaque propriétaire et chaque période : loyers encaissés, honoraires, TVA, dépenses, garantie des loyers impayés, et le montant à lui reverser. Le compte rendu se valide, se fige et se télécharge en PDF.",
    points: ["Calcul des honoraires hors taxes et de la TVA", "Reversement calculé et tracé", "Un compte rendu validé ne se modifie plus : il se contre-passe"] },
  { titre: "Un espace en ligne pour chaque propriétaire", texte: "Chaque propriétaire reçoit un lien personnel, à votre nom et à vos couleurs, pour consulter ses comptes rendus. Le lien se révoque d'un clic.",
    points: ["Lien secret, jamais indexé", "Envoyé par e-mail depuis Quittancio", "Compte rendu en PDF"] },
  { titre: "Les fonds des propriétaires, séparés des vôtres", texte: "La comptabilité distingue ce qui appartient à vos propriétaires de ce qui appartient à l'agence : fonds mandants, honoraires, charges. Les écritures validées ne se modifient pas.",
    points: ["Comptes mandants et honoraires prêts à l'emploi", "Contre-passation au lieu de modification", "Journal des actions : qui a fait quoi, quand"] },
  { titre: "Banque", texte: "Ordres de virement et prélèvements SEPA, import de relevés bancaires, rapprochement des virements avec les loyers. La lecture automatique de votre banque est proposée avec les offres payantes.",
    points: ["Prélèvements et virements SEPA", "Import de relevés (CSV, OFX, CAMT)", "Rapprochement avec les loyers"] },
  { titre: "Garantie des loyers impayés pour compte", texte: "Vous enregistrez les contrats souscrits pour vos propriétaires, vous y adhérez bail par bail, et chaque mois la cotisation est calculée. Le bordereau mensuel destiné à l'assureur se télécharge en PDF, et la cotisation du propriétaire apparaît sur son compte rendu.",
    points: ["Contrats et adhésions par bail", "Cotisation mensuelle calculée", "Bordereau mensuel en PDF"] },
  { titre: "Votre marque et vos mentions légales", texte: "Votre logo et votre couleur habillent l'espace, les documents et les e-mails. Votre signature et le tampon de l'agence sont posés sur vos quittances et courriers. Vos mentions légales y figurent : société, carte professionnelle, garant financier, assureur de responsabilité civile et médiateur, chacun avec son adresse.",
    points: ["Logo et couleur sur tous les documents", "Signature et tampon posés automatiquement", "Noms et adresses déjà saisis proposés d'un compte à l'autre", "Pied de page légal complet"] },
  { titre: "Équipe et rôles", texte: "Invitez vos collaborateurs avec le rôle qui convient : gestionnaire, comptable, assistant, lecteur. Chacun ne voit et ne fait que ce que son rôle permet, et la règle est appliquée par la base de données elle-même.",
    points: ["Invitation par e-mail", "Rôles distincts, droits vérifiés côté serveur", "Un prestataire externe peut être cloisonné"] },
  { titre: "Les envois qui partent tout seuls", texte: "Avis d'échéance, quittances, relances en quatre niveaux, appel de loyer et quittance dans un seul PDF le 25 de chaque mois, avec l'aide au logement prévisionnelle, alertes de paiement et de retard. Vous choisissez ce qui part, et vous gardez la main.",
    points: ["Révision des loyers, une à une ou en une fois", "Attestation de loyer pour la CAF, sur demande", "Congé pour reprise : lettre et planning"] },
];

export default async function PourLesPros() {
  const [paliers, options] = await Promise.all([paliersPro(), optionsPro()]);
  return (
    <div className="max-w-5xl space-y-16">
      <JsonLd donnees={donneesFil([{ nom: "Accueil", chemin: "/" }, { nom: "Pour les pros", chemin: "/pour-les-pros" }])} />
      <header>
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-email-fonce">Offre Pro Agence</p>
        <h1 className="mt-3 text-balance text-[36px] leading-[1.05] sm:text-[56px]">Gérez les loyers de vos propriétaires, au nom de chacun.</h1>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-zinc sm:text-xl">{NOM_PRODUIT} suit les loyers, prépare les documents et tient les comptes de vos mandants. Vos propriétaires retrouvent leurs comptes rendus en ligne, à votre marque.</p>
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
          <LienBouton href="/inscription" className="reflet min-h-14! px-7! text-[17px]!">Ouvrir un compte agence</LienBouton>
          <LienBouton href="#options" ton="discret">Voir les options</LienBouton>
        </div>
        <p className="mt-5 text-[15px] text-zinc">Essai de 30 jours. Logements illimités. Sans durée d'engagement : vous êtes libre.</p>
      </header>

      <section id="options" className="scroll-mt-8" aria-labelledby="t-options">
        <h2 id="t-options" className="text-balance text-[30px] leading-[1.1] sm:text-[38px]">Les options de l'offre Pro Agence</h2>
        <p className="mt-3 max-w-2xl text-lg text-zinc">Tout ce que fait l'offre pour les particuliers, plus ce qu'exige la gestion pour compte de tiers.</p>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {OPTIONS.map((o) => (
            <article key={o.titre} className="rounded-2xl border border-filet bg-page p-6">
              <h3 className="text-xl font-semibold">{o.titre}</h3>
              <p className="mt-2 text-[16px] text-zinc">{o.texte}</p>
              <ul className="mt-4 space-y-1.5 border-t border-filet pt-4 text-[15px]">{o.points.map((p) => <li key={p} className="flex gap-2.5"><span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-email" />{p}</li>)}</ul>
            </article>
          ))}
        </div>
      </section>

      {paliers.length > 0 && (
        <section id="tarif" className="scroll-mt-8" aria-labelledby="t-tarif">
          <h2 id="t-tarif" className="text-balance text-[30px] leading-[1.1] sm:text-[38px]">Un prix qui suit votre portefeuille</h2>
          <p className="mt-3 max-w-2xl text-lg text-zinc">Le prix de base dépend du nombre de logements gérés. Chaque option ajoute un supplément mensuel, ou est incluse. Vous ne payez que ce que vous activez.</p>
          <div className="mt-8"><SimulateurPrix paliers={paliers} gratuits={0} initial={20} options={options} titre="Combien coûte l'offre Pro Agence ?" /></div>
        </section>
      )}

      <section aria-labelledby="t-pas">
        <h2 id="t-pas" className="text-[26px] leading-[1.1] sm:text-[30px]">Ce que {NOM_PRODUIT} n'est pas</h2>
        <p className="mt-3 max-w-2xl text-[16px] text-zinc">Un cabinet comptable ou un conseil juridique : l'outil prépare, calcule et trace ; la validation reste celle de votre professionnel. Il ne remplace pas non plus votre logiciel de transaction.</p>
      </section>

      <section className="grid items-center gap-6 border-t-2 border-encre pt-10 sm:grid-cols-[1fr_auto] sm:gap-12" aria-labelledby="t-fin">
        <div>
          <h2 id="t-fin" className="text-balance text-[28px] leading-[1.1] sm:text-[34px]">Essayez pendant 30 jours, avec vos propres mandats.</h2>
          <p className="mt-3 max-w-xl text-lg text-zinc">Aucune carte bancaire demandée.</p>
        </div>
        <LienBouton href="/inscription" className="min-h-14! px-7! text-[17px]!">Ouvrir un compte agence</LienBouton>
      </section>
    </div>
  );
}
