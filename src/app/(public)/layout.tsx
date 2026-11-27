import Link from "next/link";
import { LogoProduit } from "@/components/marque";
import { EDITEUR } from "@/lib/produit";

export default function PagesPubliques({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-5 md:px-8">
      <header className="flex items-center justify-between border-b-2 border-encre py-5">
        <Link href="/"><LogoProduit /></Link>
        <nav className="flex gap-5 text-[15px] font-semibold">
          <Link href="/connexion" className="underline-offset-4 hover:underline">Se connecter</Link>
          <Link href="/inscription" className="text-email underline-offset-4 hover:underline">Créer un compte</Link>
        </nav>
      </header>
      <main className="flex-1 py-10 md:py-14">{children}</main>
      <footer className="border-t border-filet py-5 text-sm text-zinc">{EDITEUR}</footer>
    </div>
  );
}
