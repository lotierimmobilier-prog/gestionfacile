import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd, donneesArticle, donneesFaqArticle, donneesFil } from "@/components/donnees-structurees";
import { Photo } from "@/components/illustration";
import { LienBouton } from "@/components/ui";
import { ARTICLES, articleParSlug, articlesLies, dureeLecture } from "@/contenu/blog";
import { illustrationDe } from "@/contenu/illustrations";
import { dateLongue } from "@/lib/dates";
import { lotsGratuits } from "@/lib/offre-gratuite";

export const dynamicParams = false;
// Sans article publié, Next exige au moins un chemin : on le fournit, la page répond alors « introuvable ».
export const generateStaticParams = () => (ARTICLES.length ? ARTICLES.map((a) => ({ slug: a.slug })) : [{ slug: "aucun" }]);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = articleParSlug((await params).slug);
  if (!a) return {};
  return {
    title: a.titre, description: a.description, keywords: a.motsCles, alternates: { canonical: `/blog/${a.slug}` },
    openGraph: { type: "article", title: a.titre, description: a.description, url: `/blog/${a.slug}`, publishedTime: a.publieLe, modifiedTime: a.misAJourLe, section: a.categorie, tags: a.motsCles,
      ...(illustrationDe(a.slug, a.titre) ? { images: [{ url: illustrationDe(a.slug, a.titre)!.fichier, alt: illustrationDe(a.slug, a.titre)!.alt }] } : {}) },
  };
}

export default async function PageArticle({ params }: { params: Promise<{ slug: string }> }) {
  const a = articleParSlug((await params).slug);
  if (!a) notFound();
  const lots = await lotsGratuits();
  const lies = articlesLies(a);
  const photo = illustrationDe(a.slug, a.titre);
  return (
    <article className="max-w-3xl">
      <JsonLd donnees={donneesArticle(a, photo?.fichier)} />
      <JsonLd donnees={donneesFaqArticle(a)} />
      <JsonLd donnees={donneesFil([{ nom: "Accueil", chemin: "/" }, { nom: "Blog", chemin: "/blog" }, { nom: a.titre, chemin: `/blog/${a.slug}` }])} />
      <nav aria-label="Fil d'Ariane" className="text-[15px] font-semibold text-email"><Link href="/blog" className="underline-offset-4 hover:underline">Blog</Link> <span className="text-zinc">/ {a.categorie}</span></nav>
      <h1 className="mt-4 text-[32px] sm:text-[44px]">{a.titre}</h1>
      <p className="mt-2 text-sm text-zinc">Publié le <time dateTime={a.publieLe}>{dateLongue(a.publieLe)}</time> · mis à jour le <time dateTime={a.misAJourLe}>{dateLongue(a.misAJourLe)}</time> · {dureeLecture(a)} min de lecture</p>
      {photo && <Photo i={photo} />}
      <p className="mt-6 rounded-(--radius-carte) bg-lave p-6 text-xl font-medium leading-normal">{a.resume}</p>

      <nav aria-label="Sommaire" className="mt-8 text-[15px]">
        <p className="font-semibold">Dans cet article</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5">{a.sections.map((s, i) => <li key={s.titre}><a href={`#s${i + 1}`} className="underline-offset-4 hover:text-email hover:underline">{s.titre}</a></li>)}</ol>
      </nav>

      {a.sections.map((s, i) => (
        <section key={s.titre} id={`s${i + 1}`} className="mt-10 scroll-mt-8">
          <h2 className="text-2xl">{s.titre}</h2>
          {s.paragraphes.map((p) => <p key={p} className="mt-3 max-w-[68ch]">{p}</p>)}
          {s.liste && <ul className="mt-3 max-w-[68ch] list-disc space-y-1 pl-5">{s.liste.map((l) => <li key={l}>{l}</li>)}</ul>}
        </section>
      ))}

      <section className="mt-12" aria-labelledby="t-faq">
        <h2 id="t-faq" className="text-2xl">Questions fréquentes</h2>
        <div className="mt-4 divide-y divide-filet border-y border-filet">
          {a.faq.map((q) => (
            <details key={q.question} className="group">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-6 py-3.5">
                <h3 className="text-lg font-semibold">{q.question}</h3>
                <span aria-hidden="true" className="shrink-0 text-2xl font-light leading-none text-zinc"><span className="group-open:hidden">+</span><span className="hidden group-open:inline">−</span></span>
              </summary>
              <p className="max-w-[68ch] pb-4 text-zinc">{q.reponse}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mt-12 border-t border-filet pt-5">
        <h2 className="text-xl">Sources</h2>
        <ul className="mt-3 space-y-2 text-[15px]">
          {a.sources.map((s) => (
            <li key={s.url}><a href={s.url} rel="noopener" className="underline underline-offset-4 hover:text-email">{s.libelle}</a><span className="text-zinc">, consultée le {dateLongue(s.consulteLe)}.</span></li>
          ))}
        </ul>
        <p className="mt-4 text-[15px] text-zinc">Cet article informe ; il ne remplace pas un conseil juridique, fiscal ou comptable adapté à votre situation. Les règles évoluent : vérifiez la date de mise à jour.</p>
      </section>

      {lies.length > 0 && (
        <section className="mt-12" aria-labelledby="t-lies">
          <h2 id="t-lies" className="text-xl">À lire aussi</h2>
          <ul className="mt-3 space-y-2">{lies.map((x) => <li key={x.slug}><Link href={`/blog/${x.slug}`} className="font-semibold underline-offset-4 hover:text-email hover:underline">{x.titre}</Link></li>)}</ul>
        </section>
      )}

      <section className="mt-12 rounded-(--radius-carte) bg-lave p-7">
        <p className="text-lg">Quittancio suit vos loyers, prépare vos quittances et vos révisions : gratuit jusqu'à {lots} logement{lots > 1 ? "s" : ""}.</p>
        <LienBouton href="/inscription" className="mt-4">Créer mon compte gratuit</LienBouton>
      </section>
    </article>
  );
}
