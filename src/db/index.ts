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
  return db;
}
