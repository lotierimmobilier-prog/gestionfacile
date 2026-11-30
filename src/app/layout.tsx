import type { Metadata, Viewport } from "next";
import { lotsGratuits } from "@/lib/offre-gratuite";
import { DEVISE, NOM_PRODUIT, URL_SITE, description } from "@/lib/produit";
import { EnregistrerApplication } from "@/components/application-mobile";
import "./globals.css";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function generateMetadata(): Promise<Metadata> {
  const n = await lotsGratuits();
  return {
    metadataBase: new URL(URL_SITE),
    title: { default: `${NOM_PRODUIT} : logiciel de gestion locative gratuit jusqu'à ${n} logement${n > 1 ? "s" : ""}`, template: `%s | ${NOM_PRODUIT}` },
    description: description(n),
    applicationName: NOM_PRODUIT,
    alternates: { canonical: "/" },
    openGraph: { type: "website", locale: "fr_FR", siteName: NOM_PRODUIT, url: "/", title: `${NOM_PRODUIT}. ${DEVISE}`, description: description(n) },
    twitter: { card: "summary_large_image" },
    icons: { apple: "/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: NOM_PRODUIT, statusBarStyle: "default" },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1d3a2b" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="min-h-full">{children}<EnregistrerApplication /></body>
    </html>
  );
}
