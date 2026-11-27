// Les montants sont des nombres entiers de centimes, partout (base, calculs, API).
// Seul l'affichage passe en euros.
const format = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function euros(centimes: number): string {
  if (!Number.isInteger(centimes)) {
    throw new Error(`Montant invalide : ${centimes} n'est pas un nombre entier de centimes.`);
  }
  // Espaces ordinaires et signe moins typographique : rendu identique partout (écran, PDF, tests).
  const texte = format.format(Math.abs(centimes) / 100).replace(/[  ]/g, " ");
  return `${centimes < 0 ? "−" : ""}${texte} €`;
}
