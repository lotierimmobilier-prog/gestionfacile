// Bloc adresse d'un courrier, rédigé selon la norme AFNOR NF Z 10-011 :
// six lignes au plus, 38 caractères au plus par ligne, aucune ponctuation dans la voie,
// dernière ligne (code postal et commune) en capitales sans accent.
// À faire vérifier sur le texte de la norme avant un envoi industriel (tri automatique).
export const LIGNES_MAX = 6, CARACTERES_MAX = 38;

const sansAccent = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");
const propre = (t: string) => t.replace(/[,;.]/g, " ").replace(/\s+/g, " ").trim();

/** Coupe une ligne trop longue entre deux mots. */
function plier(ligne: string): string[] {
  const lignes: string[] = [];
  let courante = "";
  for (const mot of ligne.split(" ")) {
    const essai = courante ? `${courante} ${mot}` : mot;
    if (essai.length > CARACTERES_MAX && courante) { lignes.push(courante); courante = mot; } else courante = essai;
  }
  if (courante) lignes.push(courante.slice(0, CARACTERES_MAX));
  return lignes;
}

/** `adresse` : la voie puis « code postal commune », séparés par une virgule ou un retour à la ligne. */
export function blocAdresse(nom: string, adresse: string): string[] {
  // « 12, rue des Lilas » : la virgule après le numéro ne sépare pas deux lignes.
  const parties = adresse.replace(/(^|[,\n]\s*)(\d+(?:\s?(?:bis|ter|quater))?)\s*,\s*/gi, "$1$2 ").split(/\s*[,\n]\s*/).map((p) => p.trim()).filter(Boolean);
  const iCommune = parties.findLastIndex((p) => /^\d{5}\s+\S/.test(p));
  const commune = iCommune >= 0 ? sansAccent(propre(parties[iCommune]).replace(/-/g, " ")).toUpperCase().slice(0, CARACTERES_MAX) : null;
  const voie = parties.filter((_, i) => i !== iCommune).map(propre).filter(Boolean);
  const haut = [...plier(nom.replace(/\s+/g, " ").trim()), ...voie.flatMap(plier)];
  return commune ? [...haut.slice(0, LIGNES_MAX - 1), commune] : haut.slice(0, LIGNES_MAX);
}
