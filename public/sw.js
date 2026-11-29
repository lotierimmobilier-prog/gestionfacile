// Service worker de Quittancio : il rend l'application installable et affiche une page claire quand le réseau manque.
// Il ne conserve JAMAIS de données : ni pages de l'espace, ni réponses de l'API, ni documents. Seule la page « hors connexion »
// et les icônes sont gardées ; tout le reste va toujours chercher la version à jour sur le serveur.
const VERSION = "quittancio-v1";
const A_GARDER = ["/hors-ligne.html", "/icone-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(A_GARDER)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((noms) => Promise.all(noms.filter((n) => n !== VERSION).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || r.mode !== "navigate") return; // tout le reste passe directement par le réseau
  e.respondWith(fetch(r).catch(() => caches.match("/hors-ligne.html")));
});
