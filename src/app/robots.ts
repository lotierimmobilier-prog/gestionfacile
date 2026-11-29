import type { MetadataRoute } from "next";
import { URL_SITE } from "@/lib/produit";

// Les pages publiques sont ouvertes à tous les robots, y compris ceux des assistants
// (GPTBot, ClaudeBot, PerplexityBot, Google-Extended…) : nous voulons y être cités.
// L'espace de gestion, lui, n'a rien à faire dans un index.
const PRIVE = ["/tableau-de-bord", "/biens", "/locations", "/loyers", "/depenses", "/mandats", "/crg", "/banque", "/departs", "/documents", "/rapprochement", "/rapports", "/modeles", "/espace", "/assurances", "/revisions", "/abonnement", "/parametres", "/bienvenue", "/connexion", "/admin", "/auth", "/api", "/nouveau-mot-de-passe", "/mot-de-passe-oublie"];

export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/", disallow: PRIVE }], sitemap: `${URL_SITE}/sitemap.xml`, host: URL_SITE };
}
