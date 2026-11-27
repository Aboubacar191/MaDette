// Service worker MaDette — stratégie volontairement prudente :
// aucune page de dette, de tableau de bord ou de solde n'est jamais mise en cache.
// Mettre en cache un solde, c'est risquer d'en afficher un faux plus tard,
// exactement ce que l'app entière est censée empêcher (livrable 7 §3).
// Seuls les fichiers statiques (icônes, manifeste, page hors-ligne) sont mis en cache.

const CACHE = "madette-static-v1";
const FICHIERS_STATIQUES = ["/hors-ligne.html", "/manifest.webmanifest", "/icons/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FICHIERS_STATIQUES)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cles) => Promise.all(cles.filter((c) => c !== CACHE).map((c) => caches.delete(c))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // jamais intercepter les formulaires POST

  const url = new URL(req.url);
  const estStatique = url.pathname.startsWith("/icons/") || url.pathname === "/manifest.webmanifest";

  if (estStatique) {
    event.respondWith(caches.match(req).then((reponse) => reponse || fetch(req)));
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() => caches.match("/hors-ligne.html").then((r) => r || Response.error())),
    );
  }
  // Tout le reste (API, données) : pas d'interception, le réseau fait foi.
});
