/** Lit un montant saisi à la française (« 1 200,50 € ») et le rend en centimes ; null s'il n'est pas lisible. */
export function versCentimes(texte: string): number | null {
  const net = texte.replace(/[\s  ]/g, "").replace(/€$/, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(net)) return null;
  const [euros, decimales = ""] = net.split(".");
  // Calcul sur les chiffres, pas sur un nombre à virgule : aucun arrondi binaire.
  return Number(euros) * 100 + Number(decimales.padEnd(2, "0"));
}
