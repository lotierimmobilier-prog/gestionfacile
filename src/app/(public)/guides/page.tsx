import Link from "next/link";
import { JsonLd, donneesFil } from "@/components/donnees-structurees";
import { GUIDES } from "@/contenu/guides";
import { dateLongue } from "@/lib/dates";

export const metadata = {
  title: "Guides du bailleur",
  description: "Les règles du bail d'habitation expliquées simplement, chacune avec sa source officielle : révision du loyer, dépôt de garantie, quittance, charges, congé, préavis, état des lieux, impayés.",
  alternates: { canonical: "/guides" },
};

export default function Guides() {
  return (
    <div className="max-w-3xl">
      <JsonLd donnees={donneesFil([{ nom: "Accueil", chemin: "/" }, { nom: "Guides", chemin: "/guides" }])} />
      <h1 className="text-[32px] sm:text-[44px]">Guides du bailleur</h1>
      <p className="mt-3 text-lg text-zinc">Les règles du bail d'habitation, expliquées simplement. Chaque guide cite sa source officielle et la date à laquelle nous l'avons consultée.</p>
      <ul className="mt-8 grid gap-4">
        {GUIDES.map((g) => (
          <li key={g.slug} className="rounded-(--radius-carte) bg-lave p-6">
            <h2 className="text-2xl"><Link href={`/guides/${g.slug}`} className="underline-offset-4 hover:text-email hover:underline">{g.titre}</Link></h2>
            <p className="mt-2 text-zinc">{g.description}</p>
            <p className="mt-1 text-sm text-zinc">Mis à jour le <time dateTime={g.misAJourLe}>{dateLongue(g.misAJourLe)}</time></p>
          </li>
        ))}
      </ul>
    </div>
  );
}
