/** Lit un montant saisi à la française (« 1 200,50 € ») et le rend en centimes ; null s'il n'est pas lisible. */
export function versCentimes(texte: string): number | null {
  const net = texte.replace(/[\s  ]/g, "").replace(/€$/, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(net)) return null;
  const [euros, decimales = ""] = net.split(".");
  // Calcul sur les chiffres, pas sur un nombre à virgule : aucun arrondi binaire.
  return Number(euros) * 100 + Number(decimales.padEnd(2, "0"));
}

/** Vrai si la saisie est un montant lisible mais négatif (« -50 », « −50,5 € »). */
export function estMontantNegatif(texte: string): boolean {
  const t = texte.trim();
  return /^[-\u2212\u2013]/.test(t) && versCentimes(t.slice(1)) !== null;
}

/** Le message d'un montant refusé : « doit être un montant positif » si la valeur est un nombre négatif, sinon le message de lecture donné. */
export const messageMontant = (saisie: string, positif: string, illisible: string) => (estMontantNegatif(saisie) ? positif : illisible);
