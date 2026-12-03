import { Router } from "express";
import { randomBytes } from "node:crypto";
import type Database from "better-sqlite3";
import { chargerDette } from "../../domain/stateMachine.js";
import {
  debloquerRecuperation,
  listerToutesPersonnes,
  reinitialiserMotDePasseParAdmin,
  trouverParId,
} from "../../domain/personnes.js";
import { exigerAdmin } from "../session.js";
import { vueAdmin, type MessageSupport } from "../views.js";

/** Toutes les dettes, sans filtrer par participant — vue de supervision uniquement. */
function construireVue(db: Database.Database, messageSupport?: MessageSupport): string {
  const personnes = listerToutesPersonnes(db);
  const nomDe = (id: string) => personnes.find((p) => p.id === id)?.nom ?? "inconnu";

  const ids = db.prepare("SELECT DISTINCT dette_id FROM events WHERE type = 'DETTE_PROPOSEE'").all() as {
    dette_id: string;
  }[];
  const dettes = ids
    .map((l) => chargerDette(db, l.dette_id))
    .map((d) => ({
      id: d.id,
      preteurNom: nomDe(d.preteurId),
      emprunteurNom: nomDe(d.emprunteurId),
      montant: d.capitalInitial as number,
      soldeRestant: d.soldeRestant as number,
      etat: d.etat,
      description: d.description,
    }))
    .reverse();

  return vueAdmin({ personnes, dettes, ...(messageSupport ? { messageSupport } : {}) });
}

export function routesAdmin(db: Database.Database): Router {
  const r = Router();

  r.get("/admin", (req, res) => {
    const moi = exigerAdmin(db, req, res);
    if (!moi) return;
    res.send(construireVue(db));
  });

  r.post("/admin/personnes/:id/reinitialiser-mot-de-passe", (req, res) => {
    const moi = exigerAdmin(db, req, res);
    if (!moi) return;
    const cible = trouverParId(db, req.params.id!);
    if (!cible) {
      res.status(404).send("Compte introuvable");
      return;
    }
    const nouveauMotDePasse = randomBytes(9).toString("base64url");
    reinitialiserMotDePasseParAdmin(db, cible.id, nouveauMotDePasse);
    res.send(
      construireVue(db, {
        titre: `Nouveau mot de passe pour ${cible.nom} (@${cible.username})`,
        texte: `${nouveauMotDePasse} — communique-le-lui directement, il ne sera plus jamais affiché.`,
      }),
    );
  });

  r.post("/admin/personnes/:id/debloquer-recuperation", (req, res) => {
    const moi = exigerAdmin(db, req, res);
    if (!moi) return;
    const cible = trouverParId(db, req.params.id!);
    if (!cible) {
      res.status(404).send("Compte introuvable");
      return;
    }
    debloquerRecuperation(db, cible.id);
    res.redirect("/admin");
  });

  return r;
}
