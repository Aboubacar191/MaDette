// Journal d'événements append-only, chaîné par hash (livrable 3 §2-3, livrable 2 §2.4).
// Invariant central : AUCUNE ligne n'est jamais modifiée ni supprimée après écriture.

import { createHash, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { EventRecord, EventType, DetteId, PersonneId } from "./types.js";

/** Racine de la chaîne — hash fixe, jamais produit par un événement réel. */
export const GENESIS_HASH = sha256("MADETTE_GENESIS_V1");

export function sha256(texte: string): string {
  return createHash("sha256").update(texte, "utf8").digest("hex");
}

/** Sérialisation canonique : clés triées récursivement, pour un hash reproductible. */
export function jsonCanonique(valeur: unknown): string {
  return JSON.stringify(trier(valeur));
}

function trier(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(trier);
  if (v !== null && typeof v === "object") {
    const obj = v as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(obj).sort()) sorted[k] = trier(obj[k]);
    return sorted;
  }
  return v;
}

function calculerHash(
  prevHash: string,
  id: string,
  detteId: string,
  type: string,
  auteurId: string,
  horodatage: string,
  payloadJson: string,
): string {
  return sha256(
    [prevHash, id, detteId, type, auteurId, horodatage, payloadJson].join("|"),
  );
}

export interface NouvelEvenement {
  detteId: DetteId;
  type: EventType;
  auteurId: PersonneId;
  payload: Record<string, unknown>;
  horodatage?: string;
}

/**
 * Ajoute un événement à la fin du journal. Jamais d'UPDATE, jamais de DELETE.
 * better-sqlite3 est synchrone : pas d'interleaving possible entre la lecture
 * du dernier hash et l'insertion, donc pas de condition de course sur prevHash.
 */
export function ajouterEvenement(
  db: Database.Database,
  ev: NouvelEvenement,
): EventRecord {
  const dernier = db
    .prepare("SELECT hash FROM events ORDER BY seq DESC LIMIT 1")
    .get() as { hash: string } | undefined;
  const prevHash = dernier?.hash ?? GENESIS_HASH;

  const id = randomUUID();
  const horodatage = ev.horodatage ?? new Date().toISOString();
  const payloadJson = jsonCanonique(ev.payload);
  const hash = calculerHash(
    prevHash,
    id,
    ev.detteId,
    ev.type,
    ev.auteurId,
    horodatage,
    payloadJson,
  );

  const info = db
    .prepare(
      `INSERT INTO events (id, dette_id, type, auteur_id, horodatage, payload, prev_hash, hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, ev.detteId, ev.type, ev.auteurId, horodatage, payloadJson, prevHash, hash);

  return {
    seq: Number(info.lastInsertRowid),
    id,
    detteId: ev.detteId,
    type: ev.type,
    auteurId: ev.auteurId,
    horodatage,
    payload: ev.payload,
    prevHash,
    hash,
  };
}

function ligneVersEvenement(ligne: any): EventRecord {
  return {
    seq: ligne.seq,
    id: ligne.id,
    detteId: ligne.dette_id,
    type: ligne.type,
    auteurId: ligne.auteur_id,
    horodatage: ligne.horodatage,
    payload: JSON.parse(ligne.payload),
    prevHash: ligne.prev_hash,
    hash: ligne.hash,
  };
}

export function listerEvenementsDette(
  db: Database.Database,
  detteId: DetteId,
): EventRecord[] {
  const lignes = db
    .prepare("SELECT * FROM events WHERE dette_id = ? ORDER BY seq ASC")
    .all(detteId);
  return lignes.map(ligneVersEvenement);
}

export function listerTousLesEvenements(db: Database.Database): EventRecord[] {
  const lignes = db.prepare("SELECT * FROM events ORDER BY seq ASC").all();
  return lignes.map(ligneVersEvenement);
}

/**
 * Vérifie l'intégrité de toute la chaîne (test hostile §2 du livrable 8) :
 * rejoue chaque maillon et s'assure que le hash stocké correspond au recalcul,
 * et que prev_hash pointe bien vers le hash réel de l'événement précédent.
 */
export interface ResultatVerificationChaine {
  intacte: boolean;
  premierSeqCorrompu?: number;
}

export function verifierIntegriteChaine(
  db: Database.Database,
): ResultatVerificationChaine {
  const evenements = listerTousLesEvenements(db);
  let attendu = GENESIS_HASH;
  for (const e of evenements) {
    if (e.prevHash !== attendu) {
      return { intacte: false, premierSeqCorrompu: e.seq };
    }
    const recalcul = calculerHash(
      e.prevHash,
      e.id,
      e.detteId,
      e.type,
      e.auteurId,
      e.horodatage,
      jsonCanonique(e.payload),
    );
    if (recalcul !== e.hash) {
      return { intacte: false, premierSeqCorrompu: e.seq };
    }
    attendu = e.hash;
  }
  return { intacte: true };
}
