import { Champ } from "./ui";
import { LogoAgence } from "./marque";
import type { Marque } from "@/lib/marque";

/** Couleur générale et logo : le même bloc pour les offres Plus (seul) et Pro (avec les informations légales). */
export function ChampsIdentite({ marque }: { marque: Marque | null }) {
  return (
    <fieldset className="space-y-4">
      <legend className="text-xl font-bold">Identité visuelle</legend>
      <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
        <Champ libelle="Couleur générale" aide="Elle remplace le bleu sur les boutons, les liens et les plaques, et colore vos documents PDF. Choisissez une teinte soutenue : le texte blanc doit rester lisible dessus.">
          <input name="couleur" type="color" defaultValue={marque?.couleur ?? "#0476c0"} className="h-12 w-24 cursor-pointer rounded-[14px] border border-filet bg-page p-1" />
        </Champ>
        <label className="flex items-center gap-2 pb-2.5 text-[15px]">
          <input type="checkbox" name="couleur_origine" defaultChecked={!marque?.couleur} className="h-4 w-4 accent-email" />
          Garder le bleu d'origine
        </label>
      </div>
      <Champ libelle="Logo" aide="Image PNG, JPEG ou WebP de 200 Ko au plus, de préférence sur fond blanc ou transparent. Il remplace le logo en haut de votre espace.">
        <input name="logo" type="file" accept="image/png,image/jpeg,image/webp" className="block w-full text-[15px] file:mr-3 file:rounded-full file:border-0 file:bg-email-pale file:px-4 file:py-2.5 file:font-semibold file:text-email" />
      </Champ>
      {marque?.logo_base64 && (
        <div className="flex flex-wrap items-center gap-4">
          <LogoAgence marque={marque} nom="Logo actuel" hauteur={36} />
          <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" name="logo_retirer" className="h-4 w-4 accent-email" />Retirer ce logo</label>
        </div>
      )}
    </fieldset>
  );
}
