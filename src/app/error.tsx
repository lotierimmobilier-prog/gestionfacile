"use client";

// Écran affiché quand une page échoue : un message clair et un moyen de réessayer, sans détail technique.
export default function Erreur({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-start justify-center gap-5 px-6">
      <h1 className="text-4xl">Un problème est survenu.</h1>
      <p className="text-lg text-zinc">Vos données ne sont pas touchées. Réessayez ; si le problème continue, écrivez-nous.</p>
      <button onClick={reset} className="degrade min-h-12 rounded-full px-6 font-semibold text-white hover:brightness-110">Réessayer</button>
    </main>
  );
}
