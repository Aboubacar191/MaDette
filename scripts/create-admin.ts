// Usage : npx tsx scripts/create-admin.ts
// Crée (une seule fois) le compte admin dans la base pointée par MADETTE_DB
// (ou madette.sqlite par défaut), puis affiche les identifiants en clair —
// c'est la seule fois où ils sont affichés, rien n'est écrit sur disque en clair.

import { randomBytes } from "node:crypto";
import { ouvrirBase } from "../src/db/index.js";
import { creerCompte, marquerAdmin, CompteExistantError } from "../src/domain/personnes.js";

const FICHIER_DB = process.env.MADETTE_DB ?? "madette.sqlite";
const USERNAME = process.env.ADMIN_USERNAME ?? "admin";

const db = ouvrirBase(FICHIER_DB);

const motDePasse = randomBytes(9).toString("base64url");
const reponseSecrete = randomBytes(9).toString("base64url");

try {
  const compte = creerCompte(db, {
    telephone: "0000000000",
    nom: "Admin",
    username: USERNAME,
    motDePasse,
    questionSecrete: "Question réservée au support MaDette (non utilisée en pratique)",
    reponseSecrete,
  });
  marquerAdmin(db, compte.id);

  console.log("Compte admin créé.");
  console.log(`  username     : ${USERNAME}`);
  console.log(`  mot de passe : ${motDePasse}`);
  console.log(`  réponse secrète (récupération) : ${reponseSecrete}`);
} catch (e) {
  if (e instanceof CompteExistantError) {
    console.error(`Le nom d'utilisateur "${USERNAME}" existe déjà — rien n'a été créé.`);
    process.exitCode = 1;
  } else {
    throw e;
  }
}
