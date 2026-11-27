import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { ajouterEvenement, verifierIntegriteChaine } from "../src/domain/events.js";

function dbMemoire() {
  const db = new Database(":memory:");
  db.exec(readFileSync(new URL("../src/db/schema.sql", import.meta.url), "utf8"));
  return db;
}

describe("journal d'événements — append-only chaîné (livrable 3 §2-3)", () => {
  it("une chaîne intacte passe la vérification", () => {
    const db = dbMemoire();
    ajouterEvenement(db, { detteId: "d1", type: "DETTE_PROPOSEE", auteurId: "A", payload: { montant: 1000 } });
    ajouterEvenement(db, { detteId: "d1", type: "DETTE_CONFIRMEE", auteurId: "B", payload: {} });
    expect(verifierIntegriteChaine(db).intacte).toBe(true);
  });

  it("test hostile : 1 octet modifié dans le payload casse la vérification", () => {
    const db = dbMemoire();
    ajouterEvenement(db, { detteId: "d1", type: "DETTE_PROPOSEE", auteurId: "A", payload: { montant: 1000 } });
    ajouterEvenement(db, { detteId: "d1", type: "DETTE_CONFIRMEE", auteurId: "B", payload: {} });

    // Modification directe en base — exactement ce que l'append-only est censé empêcher.
    db.prepare("UPDATE events SET payload = ? WHERE seq = 1").run(JSON.stringify({ montant: 9000 }));

    const resultat = verifierIntegriteChaine(db);
    expect(resultat.intacte).toBe(false);
    expect(resultat.premierSeqCorrompu).toBe(1);
  });

  it("test hostile : réordonnancement du prev_hash casse la vérification", () => {
    const db = dbMemoire();
    ajouterEvenement(db, { detteId: "d1", type: "DETTE_PROPOSEE", auteurId: "A", payload: { montant: 1000 } });
    const e2 = ajouterEvenement(db, { detteId: "d1", type: "DETTE_CONFIRMEE", auteurId: "B", payload: {} });

    db.prepare("UPDATE events SET prev_hash = ? WHERE seq = ?").run("0".repeat(64), e2.seq);

    expect(verifierIntegriteChaine(db).intacte).toBe(false);
  });

  it("deux événements consécutifs n'ont jamais le même hash, même à payload identique", () => {
    const db = dbMemoire();
    const e1 = ajouterEvenement(db, { detteId: "d1", type: "DETTE_PROPOSEE", auteurId: "A", payload: { montant: 1000 } });
    const e2 = ajouterEvenement(db, { detteId: "d2", type: "DETTE_PROPOSEE", auteurId: "A", payload: { montant: 1000 } });
    expect(e1.hash).not.toBe(e2.hash);
  });
});
