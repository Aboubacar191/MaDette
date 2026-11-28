import { Router } from "express";
import type Database from "better-sqlite3";
import { enregistrerAbonnement, supprimerAbonnement, type AbonnementPush } from "../../domain/notifications.js";
import { exigerConnexion } from "../session.js";

export function routesNotifications(db: Database.Database, clePublique: string): Router {
  const r = Router();

  // Pas besoin d'être connecté : c'est juste la clé publique VAPID, elle n'a rien de secret.
  r.get("/notifications/cle-publique", (_req, res) => {
    res.type("text/plain").send(clePublique);
  });

  r.post("/notifications/abonner", (req, res) => {
    const moi = exigerConnexion(db, req, res);
    if (!moi) return;
    const abonnement = req.body as AbonnementPush;
    if (!abonnement?.endpoint || !abonnement?.keys?.p256dh || !abonnement?.keys?.auth) {
      res.status(400).json({ erreur: "Abonnement incomplet" });
      return;
    }
    enregistrerAbonnement(db, moi, abonnement);
    res.status(201).json({ ok: true });
  });

  r.post("/notifications/desabonner", (req, res) => {
    const moi = exigerConnexion(db, req, res);
    if (!moi) return;
    const { endpoint } = req.body as { endpoint?: string };
    if (endpoint) supprimerAbonnement(db, endpoint);
    res.status(200).json({ ok: true });
  });

  return r;
}
