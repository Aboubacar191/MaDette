-- Schéma V1 — MaDette
-- Règle d'or (livrable 3 §2) : AUCUNE table métier n'est modifiée en place.
-- La seule table qui compte est `events` : append-only, chaînée par hash.

-- username/password_hash sont NULL pour un contact "fantôme" créé par un ami
-- qui a noté une dette avec ce numéro avant que la personne n'ait de compte
-- (voir creerOuRecupererPersonne / creerCompte).
-- question_secrete/reponse_secrete_hash : récupération de mot de passe (pas de SMS,
-- pas d'email). Question écrite par la personne elle-même, pas une question générique
-- prédéfinie — dans un groupe d'amis fermé, "le nom de mon animal" est devinable par
-- les autres utilisateurs eux-mêmes (livrable 2 §2.1, faux profil).
-- tentatives_recuperation/recuperation_bloquee_jusqua : limite les essais sur la réponse.
CREATE TABLE IF NOT EXISTS personnes (
  id TEXT PRIMARY KEY,
  telephone TEXT UNIQUE NOT NULL,
  nom TEXT NOT NULL,
  username TEXT UNIQUE,
  password_hash TEXT,
  question_secrete TEXT,
  reponse_secrete_hash TEXT,
  tentatives_recuperation INTEGER NOT NULL DEFAULT 0,
  recuperation_bloquee_jusqua TEXT,
  cree_le TEXT NOT NULL,
  est_admin INTEGER NOT NULL DEFAULT 0
);

-- Journal d'événements append-only, chaîné par hash (livrable 2 §2.4, livrable 3 §2-3).
-- Aucune commande UPDATE ni DELETE ne doit jamais être exécutée sur cette table.
CREATE TABLE IF NOT EXISTS events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT UNIQUE NOT NULL,
  dette_id TEXT NOT NULL,
  type TEXT NOT NULL,
  auteur_id TEXT NOT NULL,
  horodatage TEXT NOT NULL,
  payload TEXT NOT NULL,     -- JSON canonique
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_dette ON events(dette_id, seq);

-- Sessions de connexion (état d'authentification éphémère, hors du journal métier).
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  personne_id TEXT NOT NULL,
  cree_le TEXT NOT NULL
);

-- Abonnements aux notifications push (une ligne par navigateur/appareil abonné).
-- endpoint est unique : un même navigateur qui se réabonne met juste à jour sa ligne.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  personne_id TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  cree_le TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_personne ON push_subscriptions(personne_id);
