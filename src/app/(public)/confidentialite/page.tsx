import { PageLegale } from "@/components/page-legale";
import { editeur } from "@/contenu/editeur";
import { NOM_PRODUIT } from "@/lib/produit";

export const metadata = { title: "Politique de confidentialité", alternates: { canonical: "/confidentialite" } };

// Projet de politique de confidentialité : à faire relire (durées de conservation, sous-traitants) avant lancement.
export default function Confidentialite() {
  const e = editeur();
  return (
    <PageLegale titre="Politique de confidentialité" majLe="2026-11-29">
      <section>
        <h2>Qui traite vos données</h2>
        <p>{e.EDITEUR_RAISON_SOCIALE}, {e.EDITEUR_ADRESSE}, est responsable du traitement des données de votre compte. Pour toute question : {e.EDITEUR_CONTACT}.</p>
        <p>Pour les données de vos locataires, c'est vous le responsable de traitement : {NOM_PRODUIT} les traite pour votre compte, selon vos instructions.</p>
      </section>
      <section>
        <h2>Quelles données, pour quoi faire</h2>
        <ul>
          <li>Votre compte : nom, prénom, adresse e-mail, mot de passe (jamais conservé en clair). Pour vous connecter et vous écrire au sujet du service.</li>
          <li>Votre gestion : logements, baux, locataires, loyers, paiements, dépenses, documents produits. Pour vous fournir le service.</li>
          <li>Coordonnées bancaires (IBAN), si vous préparez des prélèvements : elles sont chiffrées.</li>
          <li>Synchronisation bancaire (facultative, offres payantes) : si vous la choisissez, nous lisons les virements reçus sur votre compte, en lecture seule, par l'intermédiaire d'Enable Banking, prestataire agréé. Nous ne gardons que le nom de la banque, un identifiant de compte et les quatre derniers chiffres de l'IBAN. Vous pouvez retirer votre accord à tout moment depuis la page « Rapprochement » ou sur enablebanking.com/data-sharing-consents.</li>
          <li>Journal des actions : qui a fait quoi et quand, pour la sécurité et la preuve.</li>
        </ul>
        <p>Le traitement repose sur l'exécution du contrat qui nous lie. Nous ne vendons aucune donnée et n'affichons aucune publicité.</p>
      </section>
      <section>
        <h2>Cookies</h2>
        <p>Le site n'utilise que les cookies nécessaires à votre connexion. Il n'y a ni cookie publicitaire ni outil de mesure d'audience tiers : aucun bandeau de consentement n'est donc requis.</p>
      </section>
      <section>
        <h2>Où sont les données, qui y accède</h2>
        <p>Les données sont hébergées par {e.HEBERGEUR_NOM}. Les e-mails partent par notre prestataire de messagerie. Ces prestataires agissent comme sous-traitants et n'utilisent pas vos données pour leur propre compte.</p>
        <p>Chaque compte est cloisonné : un utilisateur ne voit que les données des comptes dont il est membre.</p>
      </section>
      <section>
        <h2>Combien de temps</h2>
        <p>Vos données sont conservées tant que votre compte est ouvert. À sa fermeture, elles sont supprimées, sauf celles que la loi impose de garder (pièces comptables : dix ans).</p>
      </section>
      <section>
        <h2>Vos droits</h2>
        <p>Vous pouvez accéder à vos données, les corriger, les exporter (depuis vos paramètres), en demander l'effacement ou vous opposer à leur traitement, en écrivant à {e.EDITEUR_CONTACT}. Vous pouvez aussi saisir la CNIL (cnil.fr).</p>
        <p>Si vous êtes locataire et que votre bailleur utilise {NOM_PRODUIT}, adressez-vous d'abord à lui ; nous l'aiderons à vous répondre.</p>
      </section>
    </PageLegale>
  );
}
