import type { Illustration } from "@/contenu/illustrations";

/** Photo libre de droit en tête d'une page, avec la mention de l'auteur et de la licence exigée par la licence Creative Commons. */
export function Photo({ i }: { i: Illustration }) {
  return (
    <figure className="mt-6">
      {/* Image déjà redimensionnée et compressée dans /public/blog : une balise simple suffit, avec ses dimensions pour éviter tout décalage de la page. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={i.fichier} alt={i.alt} width={i.largeur} height={i.hauteur} decoding="async" fetchPriority="high" className="h-auto w-full rounded-(--radius-carte) object-cover" />
      <figcaption className="mt-2 text-xs text-zinc">
        Photo : {i.auteur}, <a href={i.urlLicence} rel="noopener license" className="underline underline-offset-2">{i.licence}</a>, via <a href={i.urlSource} rel="noopener" className="underline underline-offset-2">Wikimedia Commons</a>.
      </figcaption>
    </figure>
  );
}
