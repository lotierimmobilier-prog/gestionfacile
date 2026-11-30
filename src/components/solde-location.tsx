import { euros } from "@/lib/argent";
import { estAJour, lignesSolde, type SoldeLocation } from "@/lib/solde-location";

const TONS = { en_retard: "font-semibold text-tampon", a_venir: "text-zinc", avance: "font-semibold text-email" } as const;

/**
 * Le solde d'une location, affiché de la même façon partout : « En retard (échu) » puis « À venir (appelé, non échu) »
 * (puis l'avance éventuelle), avec ces libellés. Rien d'échu et d'impayé : « À jour ».
 */
export function AffichageSolde({ solde, className = "" }: { solde: SoldeLocation; className?: string }) {
  const lignes = lignesSolde(solde);
  return (
    <span className={`chiffres ${className}`}>
      {estAJour(solde) && <span className="block text-zinc">À jour</span>}
      {lignes.map((l) => <span key={l.code} className={`block ${TONS[l.code]}`}>{l.libelle} : {euros(l.cents)}</span>)}
    </span>
  );
}
