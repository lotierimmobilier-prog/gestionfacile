import Link from "next/link";
import { Navigation } from "@/components/navigation";
import { deconnecter } from "@/lib/actions-compte";
import { NOM_PRODUIT } from "@/lib/produit";
import { contexte } from "@/lib/session";

export default async function Espace({ children }: { children: React.ReactNode }) {
  const { organisation, plan } = await contexte();
  return (
    <div className="mx-auto min-h-screen max-w-5xl px-5 md:px-8">
      <header className="border-b-2 border-encre pt-5 md:pt-6">
        <div className="flex items-baseline justify-between gap-4 pb-4">
          <Link href="/tableau-de-bord" className="etroit text-2xl text-email">{NOM_PRODUIT}</Link>
          <div className="flex items-baseline gap-3 text-sm text-zinc">
            <span className="hidden max-w-56 truncate sm:inline">{organisation.nom}, offre {plan.nom}</span>
            <form action={deconnecter} className="inline">
              <button className="font-semibold text-encre underline underline-offset-4 hover:text-email">Se déconnecter</button>
            </form>
          </div>
        </div>
        <Navigation />
      </header>
      <main className="pb-28 pt-8 md:pb-16 md:pt-10">{children}</main>
    </div>
  );
}
