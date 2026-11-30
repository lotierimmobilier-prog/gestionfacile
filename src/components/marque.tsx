/* eslint-disable @next/next/no-img-element -- logos servis tels quels ou en données : next/image n'apporte rien ici. */
import type { CSSProperties } from "react";
import { couleurAcceptable, declinaisons, type Marque } from "@/lib/marque";
import { NOM_PRODUIT } from "@/lib/produit";

/** Logo du produit (fourni par l'éditeur). Si le nom a été changé, on l'écrit en toutes lettres. */
export function LogoProduit({ hauteur = 34 }: { hauteur?: number }) {
  if (NOM_PRODUIT !== "Quittancio") return <span className="text-2xl font-bold text-encre">{NOM_PRODUIT}</span>;
  return <img src="/logo-quittancio.webp" alt="Quittancio.fr" width={1510} height={272} style={{ height: hauteur, width: "auto", mixBlendMode: "multiply" }} />;
}

/** Logo déposé par l'agence, s'il existe. */
export function LogoAgence({ marque, nom, hauteur = 40 }: { marque: Marque | null; nom: string; hauteur?: number }) {
  if (!marque?.logo_base64 || !marque.logo_type) return null;
  return <img src={`data:${marque.logo_type};base64,${marque.logo_base64}`} alt={nom} style={{ height: hauteur, width: "auto", maxWidth: 220 }} />;
}

/** Variables de couleur de l'agence, à poser sur le conteneur de son espace. */
export function styleDeMarque(marque: Marque | null): CSSProperties | undefined {
  if (!marque?.couleur || !couleurAcceptable(marque.couleur)) return undefined;
  const { base, fonce, pale } = declinaisons(marque.couleur);
  return { "--color-email": base, "--color-email-fonce": fonce, "--color-email-pale": pale, "--degrade-debut": fonce, "--bouton-fond": `linear-gradient(100deg, ${fonce}, ${base})`, "--bouton-texte": "#ffffff" } as CSSProperties;
}
