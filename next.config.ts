import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Les actions serveur reçoivent des fichiers (relevés bancaires, PDF de l'espace de documents, photos de téléphone jusqu'à 12 Mo) : 1 Mo par défaut ne suffit pas.
  // Hébergement mutualisé : peu de processus et de fils d'exécution autorisés. Le build travaille donc en un seul processus,
  // sans fils supplémentaires (« can't spawn worker thread », os error 11).
  experimental: {
    serverActions: { bodySizeLimit: "13mb" },
    cpus: 1, workerThreads: false, webpackBuildWorker: false,
    parallelServerCompiles: false, parallelServerBuildTraces: false, staticGenerationMaxConcurrency: 1,
  },
  // Sortie autonome : le dossier .next/standalone suffit pour faire tourner le site (image Docker).
  output: "standalone",
  poweredByHeader: false,
  // En-têtes de sécurité, sur toutes les réponses. La politique de contenu reste simple : tout vient du site
  // lui-même, sauf la police et les styles en ligne dont Next a besoin.
  async headers() {
    const csp = ["default-src 'self'", "img-src 'self' data: blob:", "style-src 'self' 'unsafe-inline'", "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"),
      "font-src 'self' data:", "connect-src 'self'" + (process.env.NODE_ENV === "production" ? "" : " ws: http://127.0.0.1:*"), "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"].join("; ");
    return [
      { source: "/:path*", headers: [
      { key: "Content-Security-Policy", value: csp },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
    ] },
      // Le service worker ne se met jamais en cache : une mise à jour doit arriver tout de suite.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
      // Le dernier en-tête déclaré l'emporte : un PDF téléchargé reste dans un bac à sable, sans aucune ressource.
      { source: "/documents/:id/telecharger", headers: [{ key: "Content-Security-Policy", value: "sandbox; default-src 'none'" }] },
      // Lecture à l'écran (visionneuse) : même page, jamais dans un autre site (frame-ancestors, SAMEORIGIN). Pas de « sandbox » : il empêche le lecteur PDF du navigateur de s'afficher.
      { source: "/documents/:id/voir", headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'self'" }, { key: "X-Frame-Options", value: "SAMEORIGIN" }] },
      { source: "/espace/:jeton/documents/:id/voir", headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'self'" }, { key: "X-Frame-Options", value: "SAMEORIGIN" }] },
      { source: "/espace/:jeton/documents/:id", headers: [{ key: "Content-Security-Policy", value: "sandbox; default-src 'none'" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
