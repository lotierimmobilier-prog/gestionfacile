/** IBAN sans espaces, en majuscules. */
export const normaliserIban = (iban: string) => iban.replace(/\s+/g, "").toUpperCase();

/** Contrôle de l'IBAN par sa clé (norme ISO 13616, modulo 97). */
export function ibanValide(iban: string): boolean {
  const n = normaliserIban(iban);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(n)) return false;
  const chiffres = (n.slice(4) + n.slice(0, 4)).replace(/[A-Z]/g, (l) => String(l.charCodeAt(0) - 55));
  let reste = 0;
  for (const c of chiffres) reste = (reste * 10 + Number(c)) % 97;
  return reste === 1;
}

/** « FR76 •••• •••• 0189 » : ce que l'écran montre, jamais l'IBAN entier. */
export const masquerIban = (iban: string) => { const n = normaliserIban(iban); return `${n.slice(0, 4)} •••• •••• ${n.slice(-4)}`; };
