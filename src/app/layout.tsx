import type { Metadata, Viewport } from "next";
import { NOM_PRODUIT } from "@/lib/produit";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: NOM_PRODUIT, template: `%s · ${NOM_PRODUIT}` },
  description: "La gestion locative simple, du premier logement au portefeuille d'une agence.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
