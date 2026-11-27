import { beforeEach, describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import {
  CompteExistantError,
  MotDePasseInvalideError,
  ReponseIncorrecteError,
  TropDeTentativesError,
  creerCompte,
  creerOuRecupererPersonne,
  reinitialiserMotDePasse,
  trouverParTelephone,
  trouverQuestionSecrete,
  verifierIdentifiants,
} from "../src/domain/personnes.js";

let db: Database.Database;

const ARGS_DE_BASE = {
  questionSecrete: "Quel est le surnom que me donnait ma grand-mère ?",
  reponseSecrete: "Pichounette",
};

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(readFileSync(new URL("../src/db/schema.sql", import.meta.url), "utf8"));
});

describe("comptes — identifiant + mot de passe", () => {
  it("refuse un mot de passe trop court", () => {
    expect(() =>
      creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "1234567", ...ARGS_DE_BASE }),
    ).toThrow(MotDePasseInvalideError);
  });

  it("refuse un nom d'utilisateur déjà pris", () => {
    creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    expect(() =>
      creerCompte(db, {
        telephone: "0700000002",
        nom: "Fatou",
        username: "awa",
        motDePasse: "autremdp12",
        ...ARGS_DE_BASE,
      }),
    ).toThrow(CompteExistantError);
  });

  it("vérifie les identifiants corrects et rejette les incorrects", () => {
    creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    expect(verifierIdentifiants(db, "awa", "motdepasse1")?.nom).toBe("Awa");
    expect(verifierIdentifiants(db, "awa", "mauvais-mdp")).toBeUndefined();
    expect(verifierIdentifiants(db, "inconnu", "motdepasse1")).toBeUndefined();
  });

  it("réclame un contact fantôme créé par un ami lors de l'inscription", () => {
    const fantome = creerOuRecupererPersonne(db, "0700000002", "Fatou (via Awa)");
    expect(fantome.username).toBeNull();

    const compte = creerCompte(db, {
      telephone: "0700000002",
      nom: "Fatou",
      username: "fatou",
      motDePasse: "motdepasse1",
      ...ARGS_DE_BASE,
    });

    // Même identité (même id), maintenant avec des identifiants.
    expect(compte.id).toBe(fantome.id);
    expect(trouverParTelephone(db, "0700000002")?.username).toBe("fatou");
  });

  it("refuse de réclamer un numéro déjà associé à un compte existant", () => {
    creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    expect(() =>
      creerCompte(db, {
        telephone: "0700000001",
        nom: "Imposteur",
        username: "autre",
        motDePasse: "motdepasse1",
        ...ARGS_DE_BASE,
      }),
    ).toThrow(CompteExistantError);
  });
});

describe("récupération de mot de passe — question personnelle", () => {
  it("expose la question mais jamais la réponse", () => {
    creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    expect(trouverQuestionSecrete(db, "awa")).toBe(ARGS_DE_BASE.questionSecrete);
    expect(trouverQuestionSecrete(db, "inconnu")).toBeUndefined();
  });

  it("réinitialise le mot de passe avec la bonne réponse", () => {
    creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    reinitialiserMotDePasse(db, {
      username: "awa",
      reponseSecrete: "Pichounette",
      nouveauMotDePasse: "nouveaumdp1",
    });
    expect(verifierIdentifiants(db, "awa", "motdepasse1")).toBeUndefined();
    expect(verifierIdentifiants(db, "awa", "nouveaumdp1")?.nom).toBe("Awa");
  });

  it("la réponse n'est pas sensible à la casse ni aux espaces", () => {
    creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    reinitialiserMotDePasse(db, {
      username: "awa",
      reponseSecrete: "  pichounette  ",
      nouveauMotDePasse: "nouveaumdp1",
    });
    expect(verifierIdentifiants(db, "awa", "nouveaumdp1")?.nom).toBe("Awa");
  });

  it("rejette une mauvaise réponse sans changer le mot de passe", () => {
    creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    expect(() =>
      reinitialiserMotDePasse(db, { username: "awa", reponseSecrete: "mauvaise", nouveauMotDePasse: "nouveaumdp1" }),
    ).toThrow(ReponseIncorrecteError);
    expect(verifierIdentifiants(db, "awa", "motdepasse1")?.nom).toBe("Awa");
  });

  it("bloque après 5 tentatives incorrectes, même avec la bonne réponse ensuite", () => {
    creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    for (let i = 0; i < 5; i++) {
      expect(() =>
        reinitialiserMotDePasse(db, { username: "awa", reponseSecrete: "mauvaise", nouveauMotDePasse: "nouveaumdp1" }),
      ).toThrow();
    }
    expect(() =>
      reinitialiserMotDePasse(db, { username: "awa", reponseSecrete: "Pichounette", nouveauMotDePasse: "nouveaumdp1" }),
    ).toThrow(TropDeTentativesError);
  });
});
