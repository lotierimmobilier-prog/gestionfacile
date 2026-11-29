import { lotsGratuits } from "@/lib/offre-gratuite";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Photo } from "@/components/illustration";
import { JsonLd, donneesFil, donneesGuide } from "@/components/donnees-structurees";
import { LienBouton } from "@/components/ui";
import { GUIDES, guideParSlug } from "@/contenu/guides";
import { illustrationDe } from "@/contenu/illustrations";
import { dateLongue } from "@/lib/dates";

export const dynamicParams = false;
export const generateStaticParams = () => GUIDES.map((g) => ({ slug: g.slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const g = guideParSlug((await params).slug);
  if (!g) return {};
  return {
    title: g.titre, description: g.description, alternates: { canonical: `/guides/${g.slug}` },
    openGraph: { type: "article", title: g.titre, description: g.description, url: `/guides/${g.slug}`, publishedTime: g.publieLe, modifiedTime: g.misAJourLe,
      ...(illustrationDe(g.slug, g.titre) ? { images: [{ url: illustrationDe(g.slug, g.titre)!.fichier, alt: illustrationDe(g.slug, g.titre)!.alt }] } : {}) },
  };
}

export default async function PageGuide({ params }: { params: Promise<{ slug: string }> }) {
  const g = guideParSlug((await params).slug);
  const lots = await lotsGratuits();
  if (!g) notFound();
  const photo = illustrationDe(g.slug, g.titre);
  return (
    <article className="max-w-3xl">
      <JsonLd donnees={donneesGuide(g, photo?.fichier)} />
      <JsonLd donnees={donneesFil([{ nom: "Accueil", chemin: "/" }, { nom: "Guides", chemin: "/guides" }, { nom: g.titre, chemin: `/guides/${g.slug}` }])} />
      <nav aria-label="Fil d'Ariane" className="text-[15px] font-semibold text-email">
        <Link href="/guides" className="underline-offset-4 hover:underline">Guides</Link>
      </nav>
      <h1 className="mt-4 text-[32px] sm:text-[44px]">{g.titre}</h1>
      <p className="mt-2 text-sm text-zinc">Mis à jour le <time dateTime={g.misAJourLe}>{dateLongue(g.misAJourLe)}</time></p>
      {photo && <Photo i={photo} />}
      <p className="mt-6 rounded-(--radius-carte) bg-lave p-6 text-xl font-medium leading-normal">{g.resume}</p>

      {g.sections.map((s) => (
        <section key={s.titre} className="mt-10">
          <h2 className="text-2xl">{s.titre}</h2>
          {s.paragraphes.map((p) => <p key={p} className="mt-3 max-w-[68ch]">{p}</p>)}
          {s.liste && <ul className="mt-3 max-w-[68ch] list-disc space-y-1 pl-5">{s.liste.map((l) => <li key={l}>{l}</li>)}</ul>}
        </section>
      ))}

      <section className="mt-12 border-t border-filet pt-5">
        <h2 className="text-xl">Sources</h2>
        <ul className="mt-3 space-y-2 text-[15px]">
          {g.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} rel="noopener" className="underline underline-offset-4 hover:text-email">{s.libelle}</a>
              <span className="text-zinc">, consultée le {dateLongue(s.consulteLe)}.</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[15px] text-zinc">Ce guide informe ; il ne remplace pas un conseil juridique adapté à votre situation.</p>
      </section>

      <section className="mt-12 rounded-(--radius-carte) bg-lave p-7">
        <p className="text-lg">Quittancio applique ces règles pour vous, gratuitement jusqu'à {lots} logement{lots > 1 ? "s" : ""}.</p>
        <LienBouton href="/inscription" className="mt-4">Créer mon compte gratuit</LienBouton>
      </section>
    </article>
  );
}
