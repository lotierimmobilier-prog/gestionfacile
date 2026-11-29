import Link from "next/link";
import { JsonLd, donneesFil } from "@/components/donnees-structurees";
import { ARTICLES, articlesParCategorie, dureeLecture } from "@/contenu/blog";
import { dateLongue } from "@/lib/dates";
import { NOM_PRODUIT, URL_SITE } from "@/lib/produit";

export const metadata = {
  title: "Blog du bailleur",
  description: "Réglementation, contrats, fiscalité et gestion d'une location expliqués simplement, chaque article avec ses sources officielles.",
  alternates: { canonical: "/blog", types: { "application/rss+xml": `${URL_SITE}/blog/feed.xml` } },
};

export default function Blog() {
  const groupes = articlesParCategorie();
  return (
    <div className="max-w-4xl">
      <JsonLd donnees={donneesFil([{ nom: "Accueil", chemin: "/" }, { nom: "Blog", chemin: "/blog" }])} />
      <h1 className="text-[32px] sm:text-[44px]">Le blog du bailleur</h1>
      <p className="mt-3 max-w-2xl text-lg text-zinc">Ce qu'un propriétaire doit savoir pour louer en règle : les règles, les délais, les impôts. Chaque article donne sa réponse en tête et cite ses sources officielles avec la date de consultation. Les règles changent : vérifiez toujours la date de mise à jour.</p>
      <p className="mt-3 text-[15px] text-zinc">{ARTICLES.length} article{ARTICLES.length > 1 ? "s" : ""} · <Link href="/blog/feed.xml" className="font-semibold text-email underline-offset-4 hover:underline">Flux RSS</Link> · Les règles pas à pas sont dans les <Link href="/guides" className="font-semibold text-email underline-offset-4 hover:underline">guides</Link>.</p>
      {groupes.length === 0 && <p className="mt-10 text-zinc">Les premiers articles arrivent bientôt.</p>}
      {groupes.map(({ categorie, articles }) => (
        <section key={categorie} className="mt-12" aria-labelledby={`c-${categorie}`}>
          <h2 id={`c-${categorie}`} className="text-2xl">{categorie}</h2>
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {articles.map((a) => (
              <li key={a.slug} className="flex flex-col rounded-(--radius-carte) bg-lave p-6">
                <h3 className="text-xl font-semibold leading-snug"><Link href={`/blog/${a.slug}`} className="underline-offset-4 hover:text-email hover:underline">{a.titre}</Link></h3>
                <p className="mt-2 flex-1 text-[15px] text-zinc">{a.description}</p>
                <p className="mt-3 text-sm text-zinc">Mis à jour le <time dateTime={a.misAJourLe}>{dateLongue(a.misAJourLe)}</time> · {dureeLecture(a)} min de lecture</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-14 text-[15px] text-zinc">Les articles du blog {NOM_PRODUIT} informent ; ils ne remplacent pas un conseil juridique, fiscal ou comptable adapté à votre situation.</p>
    </div>
  );
}
