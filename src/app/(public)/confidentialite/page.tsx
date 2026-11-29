import Link from "next/link";
import { PageLegale } from "@/components/page-legale";
import { editeur } from "@/contenu/editeur";
import { NOM_PRODUIT } from "@/lib/produit";

export const metadata = { title: "Politique de confidentialité et RGPD", alternates: { canonical: "/confidentialite" } };

// Information RGPD (articles 12 à 14). Projet à faire relire par un juriste avant lancement : durées, sous-traitants et transferts.
export default function Confidentialite() {
  const e = editeur();
  return (
    <PageLegale titre="Confidentialité et protection des données (RGPD)" majLe="2026-11-29">
      <section>
        <p>Cette page vous dit quelles données {NOM_PRODUIT} traite, pourquoi, où elles sont, combien de temps elles sont gardées et comment exercer vos droits, conformément au règlement général sur la protection des données (RGPD) et à la loi Informatique et Libertés.</p>
      </section>

      <section>
        <h2>Qui est responsable</h2>
        <p><strong>Pour les données de votre compte</strong> (identité de connexion, facturation, sécurité), le responsable du traitement est {e.EDITEUR_RAISON_SOCIALE}, {e.EDITEUR_ADRESSE}. Contact pour toute question sur vos données : <a href={`mailto:${e.EDITEUR_CONTACT}`}>{e.EDITEUR_CONTACT}</a>. Nous n'avons pas de délégué à la protection des données (DPO) : ce contact en tient lieu.</p>
        <p><strong>Pour les données de vos locataires, colocataires, candidats, propriétaires et prestataires</strong>, c'est vous, bailleur, le responsable du traitement : {NOM_PRODUIT} les traite pour votre compte, sur vos instructions, en qualité de sous-traitant (article 28). Vous devez informer ces personnes que vous utilisez un logiciel de gestion locative.</p>
      </section>

      <section>
        <h2>Quelles données, pour quoi, sur quel fondement</h2>
        <ul>
          <li><strong>Votre compte</strong> : nom, prénom, adresse e-mail, mot de passe (conservé sous forme chiffrée irréversible, jamais en clair), acceptation des conditions. Pour créer et sécuriser votre accès. Fondement : exécution du contrat.</li>
          <li><strong>Votre gestion</strong> : logements, baux, locataires (nom, adresse e-mail, téléphone, adresse), loyers, paiements, dépenses, documents, photos, messages envoyés. Pour vous fournir le service. Fondement : exécution du contrat.</li>
          <li><strong>Coordonnées bancaires</strong> (IBAN) pour recevoir les loyers ou préparer des prélèvements : chiffrées par le serveur, jamais lisibles depuis le navigateur.</li>
          <li><strong>Synchronisation bancaire</strong> (facultative, offres payantes) : avec votre accord, nous lisons les virements reçus, en lecture seule, par l'intermédiaire d'Enable Banking, prestataire agréé. Nous ne gardons que le nom de la banque, un identifiant de compte et les quatre derniers chiffres de l'IBAN, ainsi que les virements reçus. Fondement : votre consentement, que vous retirez à tout moment depuis la page « Rapprochement » ou sur enablebanking.com/data-sharing-consents.</li>
          <li><strong>E-mails automatiques</strong> (avis d'échéance, quittances, alertes) : adresses e-mail et contenu du message. Fondement : exécution du contrat ; vous réglez ce qui part dans Paramètres.</li>
          <li><strong>Journal des actions</strong> : qui a fait quoi et quand, pour la sécurité, la preuve et la prévention de la fraude. Fondement : intérêt légitime.</li>
          <li><strong>Obligations légales</strong> : conservation des pièces comptables et des documents liés à la facturation. Fondement : obligation légale.</li>
        </ul>
        <p>Nous ne vendons aucune donnée, n'affichons aucune publicité, ne faisons aucun profilage et ne prenons aucune décision automatisée produisant des effets juridiques à votre égard. Les automatismes de nuit (rapprochement, révision, envois) ne s'exécutent que si vous les activez, restent annulables et vous sont signalés.</p>
      </section>

      <section>
        <h2>Où sont les données et qui y accède</h2>
        <ul>
          <li><strong>Site et application</strong> : hébergés par {e.HEBERGEUR_NOM}, {e.HEBERGEUR_ADRESSE}.</li>
          <li><strong>Base de données et fichiers</strong> : Supabase, région Europe (Irlande), qui agit comme sous-traitant.</li>
          <li><strong>E-mails</strong> : envoyés depuis la messagerie de {NOM_PRODUIT}.</li>
          <li><strong>Lecture bancaire</strong> (si vous l'activez) : Enable Banking, prestataire agréé établi dans l'Union européenne.</li>
        </ul>
        <p>Ces prestataires n'utilisent pas vos données pour leur propre compte. Les données sont stockées dans l'Union européenne. Supabase Inc. étant une société américaine, un accès à distance de sa part peut constituer un transfert hors de l'Union : il est encadré par les clauses contractuelles types de la Commission européenne prévues dans son accord de traitement des données.</p>
        <p>Chaque compte est cloisonné par des règles d'accès au niveau de la base de données : un utilisateur ne voit que les données des comptes dont il est membre. Les accès à votre compte sont ceux des personnes que vous invitez, avec le rôle que vous leur donnez.</p>
      </section>

      <section>
        <h2>Sécurité</h2>
        <p>Connexions chiffrées (HTTPS), mots de passe hachés, coordonnées bancaires et secrets chiffrés, cloisonnement des comptes, droits vérifiés côté serveur, journal des actions, liens personnels (locataire, propriétaire) à jeton secret révocable. En cas de violation de données susceptible de vous exposer à un risque, nous vous en informons et prévenons la CNIL dans les 72 heures, comme la loi l'exige.</p>
      </section>

      <section>
        <h2>Combien de temps</h2>
        <ul>
          <li><strong>Compte ouvert</strong> : vos données sont conservées tant que le compte est ouvert.</li>
          <li><strong>Après la fermeture du compte</strong> : suppression des données de gestion à votre demande, sauf ce que la loi impose de garder (pièces comptables : dix ans).</li>
          <li><strong>Locataires sortis</strong> : le bailleur décide de la durée de conservation de son dossier ; nous recommandons de ne pas dépasser les durées usuelles (cinq ans après la fin du bail pour les pièces de gestion, dix ans pour la comptabilité).</li>
          <li><strong>Candidats non retenus</strong> : à supprimer par le bailleur dès la décision prise, au plus tard six mois après.</li>
        </ul>
      </section>

      <section>
        <h2>Vos droits</h2>
        <p>Vous avez le droit d'<strong>accéder</strong> à vos données, de les <strong>rectifier</strong>, de les <strong>effacer</strong>, de <strong>limiter</strong> leur traitement, de vous y <strong>opposer</strong>, de les <strong>recevoir dans un format réutilisable</strong> (portabilité) et de <strong>retirer votre consentement</strong> à tout moment.</p>
        <ul>
          <li>Pour récupérer une copie complète de votre compte : Paramètres, « Télécharger mes données ».</li>
          <li>Pour tout autre droit, ou pour fermer votre compte : écrivez à <a href={`mailto:${e.EDITEUR_CONTACT}`}>{e.EDITEUR_CONTACT}</a>. Nous répondons dans un délai d'un mois au plus ; il peut être prolongé de deux mois pour une demande complexe, et nous vous le disons alors.</li>
          <li>Nous pouvons vous demander de prouver votre identité avant d'agir.</li>
        </ul>
        <p><strong>Vous êtes locataire, colocataire, candidat, propriétaire ou prestataire</strong> d'un bailleur qui utilise {NOM_PRODUIT} ? Adressez-vous d'abord à lui, qui est responsable de vos données : nous l'aidons à vous répondre. Vous pouvez aussi nous écrire, nous transmettrons.</p>
        <p>Si vous estimez que vos droits ne sont pas respectés, vous pouvez saisir la CNIL : <a href="https://www.cnil.fr/fr/plaintes" rel="noopener">cnil.fr/fr/plaintes</a>.</p>
      </section>

      <section>
        <h2>Cookies</h2>
        <p>Le site n'utilise que les cookies strictement nécessaires : votre connexion, le choix du compte actif, et la préférence d'affichage du menu (conservée sur votre appareil). Il n'y a ni cookie publicitaire ni outil de mesure d'audience tiers : aucun bandeau de consentement n'est donc requis. Voir aussi les <Link href="/conditions">conditions d'utilisation</Link> et les <Link href="/mentions-legales">mentions légales</Link>.</p>
      </section>
    </PageLegale>
  );
}
