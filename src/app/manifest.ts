import type { MetadataRoute } from "next";
import { DESCRIPTION, NOM_PRODUIT } from "@/lib/produit";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: NOM_PRODUIT, short_name: NOM_PRODUIT, description: DESCRIPTION, lang: "fr", start_url: "/tableau-de-bord",
    display: "standalone", background_color: "#ffffff", theme_color: "#011331",
    icons: [{ src: "/icon.png", sizes: "192x192", type: "image/png" }],
  };
}
