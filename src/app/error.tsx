"use client";

import Link from "next/link";
import { useState } from "react";

// Écran affiché quand une page échoue : de l'humour, mais d'abord le fait que rien n'est perdu, et un moyen de repartir.
const MOTS = [
  { titre: "Aïe, on a fait une faute de frappe sur le serveur.", texte: "Un loyer en retard, on connaît. Une page en retard, c'est nouveau." },
  { titre: "Cette page a pris un congé sans préavis.", texte: "Elle aurait dû lire notre guide sur le préavis du locataire." },
  { titre: "Le serveur cherche ses clés.", texte: "Il les avait posées quelque part, juste à côté de l'état des lieux." },
  { titre: "Une quittance a glissé derrière le radiateur.", texte: "On la retrouve tout de suite. Promis, aucun loyer n'a été oublié." },
];

export default function Erreur({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [mot] = useState(() => MOTS[Math.floor(Math.random() * MOTS.length)]);
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-start justify-center gap-5 px-6">
      <svg viewBox="0 0 120 120" aria-hidden="true" className="h-24 w-24">
        <rect x="22" y="14" width="70" height="92" rx="6" fill="#f3f8fc" stroke="#0476c0" strokeWidth="3" />
        <path d="M36 38h42M36 52h42M36 66h24" stroke="#9fc3e0" strokeWidth="4" strokeLinecap="round" />
        <g transform="rotate(-14 84 86)"><rect x="52" y="72" width="62" height="28" rx="5" fill="none" stroke="#c0392b" strokeWidth="3" /><text x="83" y="92" textAnchor="middle" fontSize="16" fontWeight="800" fill="#c0392b" fontFamily="sans-serif">OUPS</text></g>
      </svg>
      <h1 className="text-balance text-4xl">{mot.titre}</h1>
      <p className="text-lg text-zinc">{mot.texte}</p>
      <p className="text-lg text-zinc"><strong className="text-encre">Vos données ne sont pas touchées.</strong> Réessayez ; si le problème continue, écrivez-nous.</p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <button onClick={reset} className="degrade min-h-12 rounded-full px-6 font-semibold text-white hover:brightness-110">Réessayer</button>
        <Link href="/" className="font-semibold text-email underline-offset-4 hover:underline">Retour à l'accueil</Link>
      </div>
    </main>
  );
}
