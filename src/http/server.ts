import express from "express";
import cookieParser from "cookie-parser";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { ouvrirBase } from "../db/index.js";
import { routesAuth } from "./routes/auth.js";
import { routesDettes } from "./routes/dettes.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);
const FICHIER_DB = process.env.MADETTE_DB ?? "madette.sqlite";

const db = ouvrirBase(FICHIER_DB);

const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
// Manifeste, icônes, service worker et page hors-ligne (PWA) — fichiers statiques uniquement,
// jamais une page générée dynamiquement (voir public/sw.js pour la raison).
app.use(express.static(join(__dirname, "../../public")));

app.get("/", (_req, res) => res.redirect("/tableau-de-bord"));
app.use(routesAuth(db));
app.use(routesDettes(db));

app.listen(PORT, () => {
  console.log(`MaDette V1 — http://localhost:${PORT}`);
});
