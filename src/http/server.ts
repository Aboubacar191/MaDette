import express from "express";
import cookieParser from "cookie-parser";
import { ouvrirBase } from "../db/index.js";
import { routesAuth } from "./routes/auth.js";
import { routesDettes } from "./routes/dettes.js";

const PORT = Number(process.env.PORT ?? 3000);
const FICHIER_DB = process.env.MADETTE_DB ?? "madette.sqlite";

const db = ouvrirBase(FICHIER_DB);

const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.get("/", (_req, res) => res.redirect("/tableau-de-bord"));
app.use(routesAuth(db));
app.use(routesDettes(db));

app.listen(PORT, () => {
  console.log(`MaDette V1 — http://localhost:${PORT}`);
});
