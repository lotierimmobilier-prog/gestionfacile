import Link from "next/link";
import { ARTICLES } from "@/contenu/blog";
import { LogoProduit } from "@/components/marque";
import { EDITEUR } from "@/lib/produit";

export default function PagesPubliques({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-5 md:px-10">
      <header className="flex items-center justify-between gap-3 py-4 sm:py-6">
        <Link href="/" className="shrink-0 [&_img]:h-6! sm:[&_img]:h-[34px]!"><LogoProduit /></Link>
        <nav className="flex items-center gap-3 whitespace-nowrap text-[15px] font-medium sm:gap-6 sm:text-[16px]">
          <Link href="/guides" className="hidden underline-offset-4 hover:underline sm:inline">Guides</Link>
          <Link href="/pour-les-pros" className="underline-offset-4 hover:underline"><span className="sm:hidden">Pros</span><span className="hidden sm:inline">Pour les pros</span></Link>
          {ARTICLES.length > 0 && <Link href="/blog" className="hidden underline-offset-4 hover:underline sm:inline">Blog</Link>}
          <Link href="/connexion" className="underline-offset-4 hover:underline"><span className="sm:hidden">Connexion</span><span className="hidden sm:inline">Se connecter</span></Link>
          <Link href="/inscription" className="degrade rounded-full px-4 py-2.5 font-semibold text-white hover:brightness-110 sm:px-5"><span className="sm:hidden">S'inscrire</span><span className="hidden sm:inline">Créer un compte</span></Link>
        </nav>
      </header>
      <main className="flex-1 py-8 md:py-12">{children}</main>
      <footer className="flex flex-wrap justify-between gap-x-8 gap-y-2 border-t border-filet py-5 text-sm text-zinc">
        <p>{EDITEUR}</p>
        <nav aria-label="Pied de page" className="flex flex-wrap gap-x-5 gap-y-1">
          <Link href="/#offres" className="hover:text-encre hover:underline">Offres</Link>
          <Link href="/#questions" className="hover:text-encre hover:underline">Questions fréquentes</Link>
          <Link href="/pour-les-pros" className="hover:text-encre hover:underline">Pour les pros</Link>
          <Link href="/guides" className="hover:text-encre hover:underline">Guides</Link>
          {ARTICLES.length > 0 && <Link href="/blog" className="hover:text-encre hover:underline">Blog</Link>}
          <Link href="/conditions" className="hover:text-encre hover:underline">Conditions générales</Link>
          <Link href="/confidentialite" className="hover:text-encre hover:underline">Confidentialité et RGPD</Link>
          <Link href="/mentions-legales" className="hover:text-encre hover:underline">Mentions légales</Link>
        </nav>
      </footer>
    </div>
  );
}
