import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));

export function ouvrirBase(fichier: string): Database.Database {
  const db = new Database(fichier);
  db.pragma("journal_mode = WAL");
  // foreign_keys inutile ici : la seule table métier est `events`, sans contrainte FK —
  // la cohérence est garantie par le chaînage de hash, pas par le schéma relationnel.
  const schema = readFileSync(join(__dirname, "schema.sql"), "utf8");
  db.exec(schema);

  // Migration additive : une base déjà en production a été créée avant l'ajout
  // d'est_admin, et CREATE TABLE IF NOT EXISTS ne rattrape pas les colonnes manquantes.
  const colonnes = db.prepare("PRAGMA table_info(personnes)").all() as { name: string }[];
  if (!colonnes.some((c) => c.name === "est_admin")) {
    db.exec("ALTER TABLE personnes ADD COLUMN est_admin INTEGER NOT NULL DEFAULT 0");
  }

  return db;
}
