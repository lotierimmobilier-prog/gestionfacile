import Link from "next/link";
import { EDITEUR, NOM_PRODUIT } from "@/lib/produit";

export default function PagesPubliques({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-5">
      <header className="flex items-center justify-between py-5">
        <Link href="/" className="font-[family-name:var(--font-titre)] text-xl font-bold text-marque">{NOM_PRODUIT}</Link>
        <nav className="flex gap-4 text-sm font-medium">
          <Link href="/connexion" className="hover:underline">Se connecter</Link>
          <Link href="/inscription" className="text-marque hover:underline">Créer un compte</Link>
        </nav>
      </header>
      <main className="flex-1 py-8">{children}</main>
      <footer className="border-t border-trait py-5 text-sm text-discret">{EDITEUR}</footer>
    </div>
  );
}
