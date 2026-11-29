"use client";

import { useId, useRef, useState } from "react";
import { Champ, classeSaisie } from "./ui";
import type { Suggestion } from "@/lib/adresse";

/**
 * Adresse, code postal et ville, avec aide à la saisie :
 *  - on tape un code postal de 5 chiffres : la ville se remplit (ou se propose, si plusieurs communes la partagent) ;
 *  - on tape le début d'une adresse : des propositions apparaissent ; en choisir une remplit les trois champs.
 * Rien n'est imposé : si le service ne répond pas, les trois champs restent des champs libres.
 */
export function ChampsAdresse({ defaut, requis = false, libelleAdresse = "Adresse", libelleCp = "Code postal", libelleVille = "Ville", aide, autoRemplir = false }: {
  defaut?: { adresse?: string | null; code_postal?: string | null; ville?: string | null };
  requis?: boolean; libelleAdresse?: string; libelleCp?: string; libelleVille?: string; aide?: string; autoRemplir?: boolean;
}) {
  const id = useId();
  const adresse = useRef<HTMLInputElement>(null), cp = useRef<HTMLInputElement>(null), ville = useRef<HTMLInputElement>(null);
  const [propositions, setPropositions] = useState<Suggestion[]>([]);
  const [communes, setCommunes] = useState<string[]>([]);
  const minuterie = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dernierCp = useRef("");
  // La ville remplie par nos soins peut être corrigée au prochain code postal ; une ville tapée à la main n'est jamais écrasée.
  const villeAuto = useRef(!defaut?.ville);

  async function appeler(params: Record<string, string>): Promise<{ communes?: string[]; suggestions?: Suggestion[] } | null> {
    try {
      const r = await fetch(`/api/adresse?${new URLSearchParams(params)}`);
      return r.ok ? await r.json() : null;
    } catch { return null; }
  }

  async function surCodePostal(valeur: string) {
    if (!/^\d{5}$/.test(valeur) || valeur === dernierCp.current) return;
    dernierCp.current = valeur;
    const rep = await appeler({ cp: valeur });
    const liste = rep?.communes ?? [];
    setCommunes(liste);
    if (liste.length >= 1 && ville.current && (villeAuto.current || !ville.current.value.trim()) && liste.length === 1) {
      ville.current.value = liste[0]; villeAuto.current = true;
    }
  }

  function surAdresse(valeur: string) {
    // Un choix dans la liste remplit les trois champs d'un coup.
    const choisie = propositions.find(p => p.libelle === valeur);
    if (choisie && adresse.current && cp.current && ville.current) {
      adresse.current.value = choisie.adresse; cp.current.value = choisie.code_postal; ville.current.value = choisie.ville;
      dernierCp.current = choisie.code_postal; villeAuto.current = true; setPropositions([]);
      return;
    }
    clearTimeout(minuterie.current);
    if (valeur.trim().length < 3) { setPropositions([]); return; }
    minuterie.current = setTimeout(async () => {
      const codeSaisi = cp.current?.value.trim() ?? "";
      const rep = await appeler({ q: valeur, ...(/^\d{5}$/.test(codeSaisi) ? { cp: codeSaisi } : {}) });
      setPropositions(rep?.suggestions ?? []);
    }, 250);
  }

  return (
    <>
      <Champ libelle={libelleAdresse} aide={aide}>
        <input ref={adresse} name="adresse" required={requis} defaultValue={defaut?.adresse ?? ""} list={`${id}-adresses`}
          autoComplete="off" onInput={e => surAdresse(e.currentTarget.value)} className={classeSaisie} />
      </Champ>
      <datalist id={`${id}-adresses`}>{propositions.map(p => <option key={p.libelle} value={p.libelle} />)}</datalist>
      <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
        <Champ libelle={libelleCp}>
          <input ref={cp} name="code_postal" required={requis} inputMode="numeric" maxLength={5} pattern="[0-9]{5}" defaultValue={defaut?.code_postal ?? ""}
            autoComplete={autoRemplir ? "postal-code" : "off"} onInput={e => surCodePostal(e.currentTarget.value.trim())} className={classeSaisie} />
        </Champ>
        <Champ libelle={libelleVille}>
          <input ref={ville} name="ville" required={requis} defaultValue={defaut?.ville ?? ""} list={`${id}-communes`}
            autoComplete={autoRemplir ? "address-level2" : "off"} onInput={() => { villeAuto.current = false; }} className={classeSaisie} />
        </Champ>
        <datalist id={`${id}-communes`}>{communes.map(c => <option key={c} value={c} />)}</datalist>
      </div>
    </>
  );
}
