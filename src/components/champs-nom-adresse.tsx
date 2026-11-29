"use client";

import { useId, useState } from "react";
import { Champ, classeSaisie } from "./ui";

type Suggestion = { nom: string; adresse: string };

/**
 * Un nom et son adresse (médiateur, garant, assureur). Les noms déjà saisis par cette personne se proposent pendant la frappe ; en choisir un
 * pré-remplit l'adresse, qu'on peut toujours corriger. Rien n'est partagé avec d'autres utilisateurs.
 */
export function ChampsNomAdresse({ libelleNom, libelleAdresse, aideNom, nomChamp, adresseChamp, defautNom, defautAdresse, suggestions }: {
  libelleNom: string; libelleAdresse: string; aideNom?: string; nomChamp: string; adresseChamp: string; defautNom: string; defautAdresse: string; suggestions: Suggestion[];
}) {
  const liste = useId();
  const [nom, setNom] = useState(defautNom);
  const [adresse, setAdresse] = useState(defautAdresse);
  const choisir = (v: string) => {
    setNom(v);
    const connue = suggestions.find((s) => s.nom.toLowerCase() === v.trim().toLowerCase());
    if (connue && !adresse.trim()) setAdresse(connue.adresse);
  };
  return (
    <>
      <Champ libelle={libelleNom} aide={aideNom}>
        <input name={nomChamp} value={nom} onChange={(e) => choisir(e.target.value)} list={liste} autoComplete="off" className={classeSaisie} />
      </Champ>
      <datalist id={liste}>{suggestions.map((s) => <option key={s.nom} value={s.nom} />)}</datalist>
      <Champ libelle={libelleAdresse} aide={nom.trim() && !adresse.trim() ? "Obligatoire : la mention légale donne le nom et l'adresse." : undefined}>
        <input name={adresseChamp} value={adresse} onChange={(e) => setAdresse(e.target.value)} autoComplete="off" className={classeSaisie} />
      </Champ>
    </>
  );
}
