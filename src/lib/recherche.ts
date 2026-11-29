const sansAccent = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Tous les mots cherchés doivent se retrouver quelque part dans le texte : sans accent, sans casse. Une recherche vide garde tout. */
export function correspondTout(champs: (string | null | undefined)[], q: string): boolean {
  const mots = sansAccent(q.trim()).split(/\s+/).filter(Boolean);
  if (!mots.length) return true;
  const foin = sansAccent(champs.filter(Boolean).join(" "));
  return mots.every((m) => foin.includes(m));
}
