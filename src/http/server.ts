import express from "express";
import cookieParser from "cookie-parser";
import { generateVAPIDKeys } from "web-push";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { ouvrirBase } from "../db/index.js";
import { configurerWebPush } from "../domain/notifications.js";
import { routesAdmin } from "./routes/admin.js";
import { routesAuth } from "./routes/auth.js";
import { routesDettes } from "./routes/dettes.js";
import { routesNotifications } from "./routes/notifications.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);
const FICHIER_DB = process.env.MADETTE_DB ?? "madette.sqlite";

const db = ouvrirBase(FICHIER_DB);

// Clés VAPID (notifications push) : à fixer en production via les variables
// d'environnement, sinon des clés éphémères sont générées à chaque démarrage —
// pratique en dev, mais ça invalide les abonnements existants à chaque redémarrage.
let vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
let vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
if (!vapidPublicKey || !vapidPrivateKey) {
  const cles = generateVAPIDKeys();
  vapidPublicKey = cles.publicKey;
  vapidPrivateKey = cles.privateKey;
  console.warn(
    "VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY absentes : clés générées pour cette session uniquement. " +
      "Fixe-les en production (docker-compose.yml) pour que les abonnements survivent aux redémarrages.",
  );
}
configurerWebPush({
  publicKey: vapidPublicKey,
  privateKey: vapidPrivateKey,
  subject: process.env.VAPID_SUBJECT ?? "mailto:notifications@madette.local",
});

const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());
// Manifeste, icônes, service worker et page hors-ligne (PWA) — fichiers statiques uniquement,
// jamais une page générée dynamiquement (voir public/sw.js pour la raison).
app.use(express.static(join(__dirname, "../../public")));

app.get("/", (_req, res) => res.redirect("/tableau-de-bord"));
app.use(routesAuth(db));
app.use(routesDettes(db));
app.use(routesNotifications(db, vapidPublicKey));
app.use(routesAdmin(db));

app.listen(PORT, () => {
  console.log(`MaDette V1 — http://localhost:${PORT}`);
});
