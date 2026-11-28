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

// Notifications push (VAPID) — le corps du message est le seul contenu transporté ;
// rien d'autre à mettre en cache ici, ça ne concerne pas les soldes.
self.addEventListener("push", (event) => {
  let donnees = { titre: "MaDette", corps: "Nouvelle activité sur MaDette.", url: "/tableau-de-bord" };
  try {
    if (event.data) {
      const recues = event.data.json();
      donnees = { titre: recues.titre || donnees.titre, corps: recues.corps || donnees.corps, url: recues.url || donnees.url };
    }
  } catch (e) {
    // payload non-JSON : on garde le message par défaut plutôt que de planter.
  }
  event.waitUntil(
    self.registration.showNotification(donnees.titre, {
      body: donnees.corps,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: donnees.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/tableau-de-bord";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((liste) => {
      for (const client of liste) {
        if (client.url.includes(url) && "focus" in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(url);
    }),
  );
});
