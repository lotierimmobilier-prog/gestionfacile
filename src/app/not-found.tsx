import Link from "next/link";
import { LogoProduit } from "@/components/marque";

export const metadata = { title: "Page introuvable" };

export default function Introuvable() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center gap-5 px-6">
      <Link href="/"><LogoProduit /></Link>
      <h1 className="text-4xl">Cette page n'existe pas.</h1>
      <p className="text-lg text-zinc">L'adresse est peut-être incomplète, ou la page a été déplacée.</p>
      <Link href="/tableau-de-bord" className="degrade rounded-full px-6 py-3 font-semibold text-white hover:brightness-110">Revenir à l'accueil</Link>
    </main>
  );
}
