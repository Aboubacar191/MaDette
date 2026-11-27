import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { Request, Response } from "express";
import type { PersonneId } from "../domain/types.js";

const COOKIE = "madette_session";

export function ouvrirSession(db: Database.Database, res: Response, personneId: PersonneId) {
  const token = randomUUID();
  db.prepare(
    "INSERT INTO sessions (token, personne_id, cree_le) VALUES (?, ?, ?)",
  ).run(token, personneId, new Date().toISOString());
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", maxAge: 1000 * 60 * 60 * 24 * 30 });
}

export function personneConnectee(db: Database.Database, req: Request): PersonneId | undefined {
  const token = req.cookies?.[COOKIE];
  if (!token) return undefined;
  const ligne = db
    .prepare("SELECT personne_id FROM sessions WHERE token = ?")
    .get(token) as { personne_id: string } | undefined;
  return ligne?.personne_id;
}

export function exigerConnexion(db: Database.Database, req: Request, res: Response): PersonneId | undefined {
  const id = personneConnectee(db, req);
  if (!id) {
    res.redirect(`/connexion?retour=${encodeURIComponent(req.originalUrl)}`);
    return undefined;
  }
  return id;
}
