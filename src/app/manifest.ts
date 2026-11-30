import type { MetadataRoute } from "next";
import { lotsGratuits } from "@/lib/offre-gratuite";
import { NOM_PRODUIT, description } from "@/lib/produit";

// Application installable : « Ajouter à l'écran d'accueil » sur iPhone, « Installer l'application » sur Android et sur ordinateur.
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  return {
    id: "/tableau-de-bord", name: NOM_PRODUIT, short_name: NOM_PRODUIT, description: description(await lotsGratuits()), lang: "fr",
    start_url: "/tableau-de-bord", scope: "/", display: "standalone", orientation: "portrait", categories: ["finance", "business", "productivity"],
    background_color: "#edf1e8", theme_color: "#1d3a2b",
    icons: [
      { src: "/icone-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icone-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Loyers", url: "/loyers", icons: [{ src: "/icone-192.png", sizes: "192x192" }] },
      { name: "Locations", url: "/locations", icons: [{ src: "/icone-192.png", sizes: "192x192" }] },
      { name: "Documents", url: "/documents", icons: [{ src: "/icone-192.png", sizes: "192x192" }] },
    ],
  };
}
