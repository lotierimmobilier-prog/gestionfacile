import Link from "next/link";
import { LogOut } from "lucide-react";
import { Navigation } from "@/components/navigation";
import { Pastille } from "@/components/ui";
import { deconnecter } from "@/lib/actions-compte";
import { NOM_PRODUIT } from "@/lib/produit";
import { contexte } from "@/lib/session";

export default async function Espace({ children }: { children: React.ReactNode }) {
  const { organisation, plan } = await contexte();
  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col md:flex-row">
      <aside className="flex items-center justify-between gap-4 px-5 py-4 md:w-60 md:flex-col md:items-stretch md:justify-start md:gap-6 md:py-6">
        <div>
          <Link href="/tableau-de-bord" className="font-[family-name:var(--font-titre)] text-xl font-bold text-marque">{NOM_PRODUIT}</Link>
          <p className="mt-1 flex items-center gap-2 text-sm text-discret">
            <span className="max-w-36 truncate">{organisation.nom}</span>
            <Pastille ton="marque">{plan.nom}</Pastille>
          </p>
        </div>
        <Navigation />
        <form action={deconnecter} className="md:mt-auto">
          <button className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-discret hover:bg-creux hover:text-encre">
            <LogOut className="h-4 w-4" aria-hidden="true" /> Se déconnecter
          </button>
        </form>
      </aside>
      <main className="flex-1 px-5 pb-24 pt-2 md:px-8 md:py-8">{children}</main>
    </div>
  );
}
