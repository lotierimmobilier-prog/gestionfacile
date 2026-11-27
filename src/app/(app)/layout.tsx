import Link from "next/link";
import { LogoAgence, LogoProduit, styleDeMarque } from "@/components/marque";
import { Navigation } from "@/components/navigation";
import { deconnecter } from "@/lib/actions-compte";
import { mentionsLegales } from "@/lib/marque";
import { NOM_PRODUIT } from "@/lib/produit";
import { contexte } from "@/lib/session";

// L'espace de gestion ne doit apparaître dans aucun index.
export const metadata = { robots: { index: false, follow: false } };

export default async function Espace({ children }: { children: React.ReactNode }) {
  const { organisation, plan, marque } = await contexte();
  const mentions = marque ? mentionsLegales(marque) : "";
  const logoAgence = Boolean(marque?.logo_base64);
  return (
    <div style={styleDeMarque(marque)} className="mx-auto flex min-h-screen max-w-5xl flex-col px-5 md:px-8">
      <header className="border-b-2 border-encre pt-5 md:pt-6">
        <div className="flex items-center justify-between gap-4 pb-4">
          <Link href="/tableau-de-bord" className="flex items-center gap-3">
            {logoAgence ? <LogoAgence marque={marque} nom={organisation.nom} /> : <LogoProduit />}
          </Link>
          <div className="flex items-baseline gap-3 text-sm text-zinc">
            <span className="hidden max-w-56 truncate sm:inline">{organisation.nom}, offre {plan.nom}</span>
            <form action={deconnecter} className="inline">
              <button className="font-semibold text-encre underline underline-offset-4 hover:text-email">Se déconnecter</button>
            </form>
          </div>
        </div>
        <Navigation />
      </header>
      <main className="flex-1 pb-12 pt-8 md:pt-10">{children}</main>
      {(mentions || logoAgence) && (
        <footer className="border-t border-filet pb-24 pt-4 text-[13px] leading-relaxed text-zinc md:pb-6">
          {mentions && <p>{mentions}</p>}
          {marque?.mentions_libres && <p className="whitespace-pre-line">{marque.mentions_libres}</p>}
          {logoAgence && <p className="mt-1">Espace géré avec {NOM_PRODUIT}.</p>}
        </footer>
      )}
      {!(mentions || logoAgence) && <div className="h-20 md:h-0" />}
    </div>
  );
}
