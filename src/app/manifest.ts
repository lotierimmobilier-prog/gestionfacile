import type { MetadataRoute } from "next";
import { lotsGratuits } from "@/lib/offre-gratuite";
import { NOM_PRODUIT, description } from "@/lib/produit";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  return {
    name: NOM_PRODUIT, short_name: NOM_PRODUIT, description: description(await lotsGratuits()), lang: "fr", start_url: "/tableau-de-bord",
    display: "standalone", background_color: "#ffffff", theme_color: "#011331",
    icons: [{ src: "/icon.png", sizes: "192x192", type: "image/png" }],
  };
}
