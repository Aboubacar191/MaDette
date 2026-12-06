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
  debloquerRecuperation,
  estAdmin,
  listerToutesPersonnes,
  marquerAdmin,
  modifierPersonneParAdmin,
  reinitialiserMotDePasse,
  reinitialiserMotDePasseParAdmin,
  supprimerCompteParAdmin,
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

describe("support admin", () => {
  it("marque un compte admin et le reflète dans estAdmin et listerToutesPersonnes", () => {
    const awa = creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    expect(estAdmin(db, awa.id)).toBe(false);

    marquerAdmin(db, awa.id);

    expect(estAdmin(db, awa.id)).toBe(true);
    expect(listerToutesPersonnes(db).find((p) => p.id === awa.id)?.estAdmin).toBe(true);
  });

  it("réinitialise le mot de passe sans connaître la réponse secrète", () => {
    const awa = creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    reinitialiserMotDePasseParAdmin(db, awa.id, "nouveaumdp1");
    expect(verifierIdentifiants(db, "awa", "motdepasse1")).toBeUndefined();
    expect(verifierIdentifiants(db, "awa", "nouveaumdp1")?.nom).toBe("Awa");
  });

  it("refuse un mot de passe trop court même venant d'un admin", () => {
    const awa = creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    expect(() => reinitialiserMotDePasseParAdmin(db, awa.id, "court")).toThrow(MotDePasseInvalideError);
  });

  it("débloque une récupération bloquée et remet les tentatives à zéro", () => {
    const awa = creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    for (let i = 0; i < 5; i++) {
      expect(() =>
        reinitialiserMotDePasse(db, { username: "awa", reponseSecrete: "mauvaise", nouveauMotDePasse: "nouveaumdp1" }),
      ).toThrow();
    }
    expect(listerToutesPersonnes(db).find((p) => p.id === awa.id)?.bloqueeJusqua).not.toBeNull();

    debloquerRecuperation(db, awa.id);

    expect(listerToutesPersonnes(db).find((p) => p.id === awa.id)?.bloqueeJusqua).toBeNull();
    reinitialiserMotDePasse(db, { username: "awa", reponseSecrete: "Pichounette", nouveauMotDePasse: "nouveaumdp1" });
    expect(verifierIdentifiants(db, "awa", "nouveaumdp1")?.nom).toBe("Awa");
  });

  it("corrige le nom, le téléphone et le username d'un compte", () => {
    const awa = creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    modifierPersonneParAdmin(db, awa.id, { nom: "Awa K.", telephone: "0700000099", username: "awak" });
    const relue = listerToutesPersonnes(db).find((p) => p.id === awa.id)!;
    expect(relue.nom).toBe("Awa K.");
    expect(relue.telephone).toBe("0700000099");
    expect(relue.username).toBe("awak");
  });

  it("refuse un téléphone déjà utilisé par un autre compte", () => {
    const awa = creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    creerCompte(db, { telephone: "0700000002", nom: "Fatou", username: "fatou", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    expect(() =>
      modifierPersonneParAdmin(db, awa.id, { nom: "Awa", telephone: "0700000002", username: "awa" }),
    ).toThrow(CompteExistantError);
  });

  it("refuse un username déjà pris par un autre compte", () => {
    const awa = creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    creerCompte(db, { telephone: "0700000002", nom: "Fatou", username: "fatou", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    expect(() =>
      modifierPersonneParAdmin(db, awa.id, { nom: "Awa", telephone: "0700000001", username: "fatou" }),
    ).toThrow(CompteExistantError);
  });

  it("peut remettre un compte en contact fantôme en effaçant son username", () => {
    const awa = creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    modifierPersonneParAdmin(db, awa.id, { nom: "Awa", telephone: "0700000001", username: null });
    expect(listerToutesPersonnes(db).find((p) => p.id === awa.id)?.username).toBeNull();
  });

  it("supprime un compte : redevient fantôme, coupe sessions et abonnements push, mais garde l'id et le nom", () => {
    const awa = creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    db.prepare("INSERT INTO sessions (token, personne_id, cree_le) VALUES (?, ?, ?)").run("tok1", awa.id, new Date().toISOString());
    db.prepare(
      "INSERT INTO push_subscriptions (id, personne_id, endpoint, p256dh, auth, cree_le) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("sub1", awa.id, "https://push.example/awa", "p", "a", new Date().toISOString());

    supprimerCompteParAdmin(db, awa.id);

    expect(verifierIdentifiants(db, "awa", "motdepasse1")).toBeUndefined();
    const relue = listerToutesPersonnes(db).find((p) => p.id === awa.id)!;
    expect(relue.username).toBeNull();
    expect(relue.nom).toBe("Awa");
    expect(relue.id).toBe(awa.id);
    expect(db.prepare("SELECT 1 FROM sessions WHERE personne_id = ?").get(awa.id)).toBeUndefined();
    expect(db.prepare("SELECT 1 FROM push_subscriptions WHERE personne_id = ?").get(awa.id)).toBeUndefined();
  });

  it("un compte supprimé peut être réclamé à nouveau avec le même numéro, comme un contact fantôme ordinaire", () => {
    const awa = creerCompte(db, { telephone: "0700000001", nom: "Awa", username: "awa", motDePasse: "motdepasse1", ...ARGS_DE_BASE });
    supprimerCompteParAdmin(db, awa.id);

    const reclame = creerCompte(db, {
      telephone: "0700000001",
      nom: "Awa K.",
      username: "awak",
      motDePasse: "nouveaumdp1",
      ...ARGS_DE_BASE,
    });
    expect(reclame.id).toBe(awa.id);
    expect(verifierIdentifiants(db, "awak", "nouveaumdp1")?.id).toBe(awa.id);
  });
});
