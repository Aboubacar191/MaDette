import { beforeEach, describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { creerOuRecupererPersonne } from "../src/domain/personnes.js";
import {
  cleVapidConfiguree,
  enregistrerAbonnement,
  listerAbonnements,
  notifierPersonne,
  supprimerAbonnement,
} from "../src/domain/notifications.js";

let db: Database.Database;

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(readFileSync(new URL("../src/db/schema.sql", import.meta.url), "utf8"));
});

describe("abonnements aux notifications push", () => {
  it("enregistre puis liste un abonnement", () => {
    const awa = creerOuRecupererPersonne(db, "0700000001", "Awa");
    enregistrerAbonnement(db, awa.id, {
      endpoint: "https://push.example/abc",
      keys: { p256dh: "clé-p256dh", auth: "clé-auth" },
    });

    const abonnements = listerAbonnements(db, awa.id);
    expect(abonnements).toHaveLength(1);
    expect(abonnements[0]).toMatchObject({ endpoint: "https://push.example/abc", p256dh: "clé-p256dh", auth: "clé-auth" });
  });

  it("met à jour l'abonnement existant plutôt que d'en créer un second (même endpoint)", () => {
    const awa = creerOuRecupererPersonne(db, "0700000001", "Awa");
    enregistrerAbonnement(db, awa.id, { endpoint: "https://push.example/abc", keys: { p256dh: "a", auth: "b" } });
    enregistrerAbonnement(db, awa.id, { endpoint: "https://push.example/abc", keys: { p256dh: "c", auth: "d" } });

    const abonnements = listerAbonnements(db, awa.id);
    expect(abonnements).toHaveLength(1);
    expect(abonnements[0]).toMatchObject({ p256dh: "c", auth: "d" });
  });

  it("ne mélange pas les abonnements de deux personnes différentes", () => {
    const awa = creerOuRecupererPersonne(db, "0700000001", "Awa");
    const fatou = creerOuRecupererPersonne(db, "0700000002", "Fatou");
    enregistrerAbonnement(db, awa.id, { endpoint: "https://push.example/awa", keys: { p256dh: "a", auth: "b" } });
    enregistrerAbonnement(db, fatou.id, { endpoint: "https://push.example/fatou", keys: { p256dh: "c", auth: "d" } });

    expect(listerAbonnements(db, awa.id).map((a) => a.endpoint)).toEqual(["https://push.example/awa"]);
    expect(listerAbonnements(db, fatou.id).map((a) => a.endpoint)).toEqual(["https://push.example/fatou"]);
  });

  it("supprime un abonnement par endpoint", () => {
    const awa = creerOuRecupererPersonne(db, "0700000001", "Awa");
    enregistrerAbonnement(db, awa.id, { endpoint: "https://push.example/abc", keys: { p256dh: "a", auth: "b" } });
    supprimerAbonnement(db, "https://push.example/abc");
    expect(listerAbonnements(db, awa.id)).toHaveLength(0);
  });

  it("n'envoie rien tant que les clés VAPID ne sont pas configurées, sans planter", async () => {
    expect(cleVapidConfiguree()).toBe(false);
    const awa = creerOuRecupererPersonne(db, "0700000001", "Awa");
    enregistrerAbonnement(db, awa.id, { endpoint: "https://push.example/abc", keys: { p256dh: "a", auth: "b" } });

    await expect(
      notifierPersonne(db, awa.id, { titre: "MaDette", corps: "Test", url: "/tableau-de-bord" }),
    ).resolves.toBeUndefined();

    // Pas de clé VAPID → aucune tentative d'envoi, donc l'abonnement reste intact.
    expect(listerAbonnements(db, awa.id)).toHaveLength(1);
  });
});
