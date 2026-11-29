// Aide à la saisie des adresses françaises, avec les services publics gratuits de l'État (sans clé, sans compte) :
//   - geo.api.gouv.fr : les communes d'un code postal ;
//   - data.geopf.fr (Géoplateforme, ex Base Adresse Nationale) : les adresses.
// Ces appels passent par le serveur (route /api/adresse) : le navigateur n'appelle jamais un site tiers, et la politique de
// contenu du site reste stricte. Seul le texte tapé dans le champ part vers ces services : aucune donnée de compte.

export interface Suggestion { libelle: string; adresse: string; code_postal: string; ville: string }

const DELAI_MS = 4000;

type Chercheur = (url: string) => Promise<unknown>;

const par_defaut: Chercheur = async url => {
  const r = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS), headers: { Accept: "application/json" }, next: { revalidate: 86_400 } });
  if (!r.ok) throw new Error(`réponse ${r.status}`);
  return r.json();
};

export const estCodePostal = (s: string) => /^\d{5}$/.test(s);

/** Les communes qui portent ce code postal (une seule le plus souvent). Une liste vide si le service ne répond pas. */
export async function communesDuCodePostal(cp: string, chercher: Chercheur = par_defaut): Promise<string[]> {
  if (!estCodePostal(cp)) return [];
  try {
    const rep = await chercher(`https://geo.api.gouv.fr/communes?codePostal=${cp}&fields=nom&format=json`);
    if (!Array.isArray(rep)) return [];
    return rep.map(c => (c as { nom?: unknown }).nom).filter((n): n is string => typeof n === "string" && n.length > 0).slice(0, 20);
  } catch (e) {
    console.error("[adresse] communes indisponibles :", e instanceof Error ? e.message : e);
    return [];
  }
}

/** Jusqu'à cinq adresses qui ressemblent au texte tapé, limitées au code postal s'il est connu. */
export async function suggestionsAdresse(q: string, cp: string | null, chercher: Chercheur = par_defaut): Promise<Suggestion[]> {
  const texte = q.trim().slice(0, 120);
  if (texte.length < 3) return [];
  const params = new URLSearchParams({ q: texte, limit: "5", autocomplete: "1" });
  if (cp && estCodePostal(cp)) params.set("postcode", cp);
  try {
    const rep = await chercher(`https://data.geopf.fr/geocodage/search?${params}`) as { features?: unknown };
    if (!Array.isArray(rep?.features)) return [];
    const vues = new Set<string>();
    const sortie: Suggestion[] = [];
    for (const f of rep.features) {
      const p = (f as { properties?: Record<string, unknown> }).properties ?? {};
      const adresse = typeof p.name === "string" ? p.name : "";
      const code_postal = typeof p.postcode === "string" ? p.postcode : "";
      const ville = typeof p.city === "string" ? p.city : "";
      if (!adresse || !estCodePostal(code_postal) || !ville) continue;
      const libelle = `${adresse}, ${code_postal} ${ville}`;
      if (vues.has(libelle)) continue;
      vues.add(libelle);
      sortie.push({ libelle, adresse, code_postal, ville });
    }
    return sortie;
  } catch (e) {
    console.error("[adresse] adresses indisponibles :", e instanceof Error ? e.message : e);
    return [];
  }
}
