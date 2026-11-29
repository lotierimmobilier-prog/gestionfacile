import Link from "next/link";
import { PageLegale } from "@/components/page-legale";
import { editeur } from "@/contenu/editeur";
import { lotsGratuits } from "@/lib/offre-gratuite";
import { NOM_PRODUIT } from "@/lib/produit";

export const metadata = { title: "Conditions générales d'utilisation", alternates: { canonical: "/conditions" } };

// Projet de conditions générales : à faire relire par un avocat avant d'ouvrir les offres payantes.
export default async function Conditions() {
  const e = editeur(), n = await lotsGratuits();
  return (
    <PageLegale titre="Conditions générales d'utilisation" majLe="2026-11-29">
      <section>
        <h2>1. Objet</h2>
        <p>Ces conditions règlent l'usage de {NOM_PRODUIT}, service en ligne de gestion locative édité par {e.EDITEUR_RAISON_SOCIALE}. Créer un compte vaut acceptation de ces conditions.</p>
      </section>
      <section>
        <h2>2. Le service</h2>
        <p>{NOM_PRODUIT} vous aide à suivre vos locations : loyers, quittances, relances, révision annuelle, charges, départ du locataire, aide à la déclaration. Il prépare des documents et des calculs ; vous les vérifiez et vous décidez.</p>
        <p>Le service ne constitue ni un conseil juridique, ni un conseil fiscal, ni une tenue de comptabilité réglementée.</p>
      </section>
      <section>
        <h2>3. Compte</h2>
        <p>Vous créez un compte avec une adresse e-mail et un mot de passe que vous gardez secrets. Vous êtes responsable de l'exactitude des informations saisies et de l'usage fait de votre compte.</p>
      </section>
      <section>
        <h2>4. Offres et prix</h2>
        <p>L'offre gratuite comprend jusqu'à {n} logement{n > 1 ? "s" : ""}, sans limite de durée. Le nombre de logements compris peut évoluer ; un changement ne retire aucun logement déjà enregistré.</p>
        <p>Les offres payantes ne sont pas encore commercialisées. Leurs prix et leurs conditions vous seront présentés avant toute souscription ; rien ne vous sera facturé sans votre accord exprès.</p>
      </section>
      <section>
        <h2>5. Vos données</h2>
        <p>Les données que vous saisissez vous appartiennent. Vous pouvez les exporter à tout moment depuis vos paramètres. Leur traitement est décrit dans la <Link href="/confidentialite">politique de confidentialité</Link>.</p>
        <p>Vous saisissez des informations sur vos locataires : vous en êtes le responsable de traitement, et {e.EDITEUR_RAISON_SOCIALE} agit pour votre compte, en sous-traitant.</p>
      </section>
      <section>
        <h2>6. Disponibilité</h2>
        <p>Nous faisons de notre mieux pour que le service soit disponible et vos données sauvegardées, sans pouvoir le garantir en toute circonstance. Gardez une copie des documents importants.</p>
      </section>
      <section>
        <h2>7. Responsabilité</h2>
        <p>Vous restez seul responsable de vos décisions de bailleur, des courriers que vous envoyez et de vos déclarations. La responsabilité de l'éditeur ne peut être engagée pour une erreur de saisie, un usage du service contraire à la loi ou une conséquence indirecte de son utilisation.</p>
      </section>
      <section>
        <h2>8. Fin du compte</h2>
        <p>Vous pouvez demander la fermeture de votre compte à tout moment en écrivant à {e.EDITEUR_CONTACT}. Nous pouvons suspendre un compte utilisé de façon frauduleuse ou contraire à ces conditions.</p>
      </section>
      <section>
        <h2>9. Évolution et droit applicable</h2>
        <p>Ces conditions peuvent évoluer ; vous en êtes informé avant leur entrée en vigueur. Elles sont soumises au droit français. Si vous êtes un consommateur, vous pouvez recourir gratuitement à un médiateur de la consommation ; ses coordonnées vous sont communiquées sur demande.</p>
      </section>
    </PageLegale>
  );
}
