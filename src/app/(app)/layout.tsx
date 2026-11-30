import Link from "next/link";
import { MenuAdmin } from "@/components/menu-admin";
import { LogoAgence, LogoProduit, styleDeMarque } from "@/components/marque";
import { MenuMobile, Navigation } from "@/components/navigation";
import { SelecteurCompte } from "@/components/selecteur-compte";
import { deconnecter } from "@/lib/actions-compte";
import { mentionsLegales } from "@/lib/marque";
import { NOM_PRODUIT } from "@/lib/produit";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// L’espace de gestion ne doit apparaître dans aucun index.
export const metadata = { robots: { index: false, follow: false } };

export default async function Espace({ children }: { children: React.ReactNode }) {
  // contexte() ne rend aucune marque d'agence sur l'offre gratuite : l'habillage appartient aux offres payantes.
  const { organisation, plan, marque, comptes } = await contexte();
  const { data: admin } = await (await supabaseServeur()).rpc("est_admin_plateforme");
  const mentions = marque ? mentionsLegales(marque) : "";
  const logoAgence = Boolean(marque?.logo_base64);
  return (
    <div style={styleDeMarque(marque)} className="flex min-h-screen flex-col bg-lave">
      <header className="bg-page pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-7xl px-5 md:px-8">
          <div className="flex items-center justify-between gap-6 pb-3 pt-4">
            <Link href="/tableau-de-bord" className="flex items-center">
              {logoAgence ? <LogoAgence marque={marque} nom={organisation.nom} /> : <LogoProduit />}
            </Link>
            <div className="flex items-center gap-4 text-sm text-zinc">
              {comptes.length > 1 && <SelecteurCompte comptes={comptes} actif={organisation.id} />}
              <span className="hidden max-w-56 truncate sm:inline">{organisation.nom}, offre {plan.nom}</span>
              {admin && <MenuAdmin />}
              <MenuMobile pro={plan.edition === "pro"} compte={`${organisation.nom}, offre ${plan.nom}`} deconnecter={deconnecter} />
              <form action={deconnecter} className="hidden md:inline">
                <button className="font-semibold text-encre underline-offset-4 hover:text-email hover:underline">Se déconnecter</button>
              </form>
            </div>
          </div>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-8 px-5 md:px-8">
        <Navigation pro={plan.edition === "pro"} />
        <main className="min-w-0 flex-1 pb-12 pt-8 md:pt-10">{children}</main>
      </div>
      {(mentions || logoAgence) && (
        <footer className="mx-auto w-full max-w-7xl px-5 pb-24 pt-2 text-[13px] leading-relaxed text-zinc md:px-8 md:pb-8">
          {mentions && <p>{mentions}</p>}
          {marque?.mentions_libres && <p className="whitespace-pre-line">{marque.mentions_libres}</p>}
          {logoAgence && <p className="mt-1">Espace géré avec {NOM_PRODUIT}.</p>}
        </footer>
      )}
      {!mentions && !logoAgence && <div className="h-20 md:h-0" />}
    </div>
  );
}
