import { PageLegale } from "@/components/page-legale";
import { editeur } from "@/contenu/editeur";
import { NOM_PRODUIT, URL_SITE } from "@/lib/produit";

export const metadata = { title: "Mentions légales", alternates: { canonical: "/mentions-legales" } };

export default function MentionsLegales() {
  const e = editeur();
  return (
    <PageLegale titre="Mentions légales" majLe="2026-11-29">
      <section>
        <h2>Éditeur du site</h2>
        <p>Le site {URL_SITE.replace("https://", "")} et le service {NOM_PRODUIT} sont édités par {e.EDITEUR_RAISON_SOCIALE}, {e.EDITEUR_FORME_JURIDIQUE}, immatriculée sous le numéro {e.EDITEUR_SIREN}.</p>
        <p>Siège social : {e.EDITEUR_ADRESSE}.</p>
        <p>Directeur de la publication : {e.EDITEUR_DIRECTEUR_PUBLICATION}.</p>
        <p>Contact : {e.EDITEUR_CONTACT}.</p>
      </section>
      <section>
        <h2>Médiation de la consommation</h2>
        <p>Si vous êtes un consommateur et qu'un différend n'a pas pu être réglé avec nous, vous pouvez saisir gratuitement le médiateur : {e.EDITEUR_MEDIATEUR}.</p>
      </section>
      <section>
        <h2>Hébergement</h2>
        <p>Le site est hébergé par {e.HEBERGEUR_NOM}, {e.HEBERGEUR_ADRESSE}.</p>
      </section>
      <section>
        <h2>Propriété intellectuelle</h2>
        <p>Le nom {NOM_PRODUIT}, le logo, les textes et le logiciel sont la propriété de l'éditeur. Les données que vous saisissez restent les vôtres.</p>
      </section>
      <section>
        <h2>Nature du service</h2>
        <p>{NOM_PRODUIT} est un outil d'aide à la gestion locative. Il ne remplace ni un comptable, ni un avocat, ni un conseil fiscal. Les modèles de courriers et les calculs sont fournis à titre d'aide : vous restez responsable de leur usage.</p>
      </section>
    </PageLegale>
  );
}
