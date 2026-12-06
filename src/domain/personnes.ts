// Comptes — identifiant + mot de passe (pas d'OTP SMS : un SMS a un coût,
// un mot de passe non). Important : ceci identifie une personne pour l'usage
// de l'appli V1, mais n'a AUCUNE valeur de signature légale (livrable 1 §2.C, reporté V2).

import type Database from "better-sqlite3";
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import type { PersonneId } from "./types.js";

export interface Personne {
  id: PersonneId;
  telephone: string;
  nom: string;
  username: string | null;
}

export interface PersonneAdmin {
  id: PersonneId;
  telephone: string;
  nom: string;
  username: string | null;
  creeLe: string;
  estAdmin: boolean;
  bloqueeJusqua: string | null;
}

export class CompteExistantError extends Error {}
export class MotDePasseInvalideError extends Error {}
export class CompteInconnuError extends Error {}
export class ReponseIncorrecteError extends Error {}
export class TropDeTentativesError extends Error {}

const MAX_TENTATIVES = 5;
const DUREE_BLOCAGE_MS = 15 * 60 * 1000;

function hacherSecret(valeur: string): string {
  const sel = randomBytes(16).toString("hex");
  const hash = scryptSync(valeur, sel, 64).toString("hex");
  return `${sel}:${hash}`;
}

function secretCorrespond(valeur: string, stocke: string): boolean {
  const [sel, hashAttendu] = stocke.split(":");
  if (!sel || !hashAttendu) return false;
  const calcule = scryptSync(valeur, sel, 64);
  const attendu = Buffer.from(hashAttendu, "hex");
  return calcule.length === attendu.length && timingSafeEqual(calcule, attendu);
}

/** Trim + minuscules : on ne veut pas qu'un accord sur "Paris" échoue face à "paris". */
function normaliserReponse(reponse: string): string {
  return reponse.trim().toLowerCase();
}

function ligneVersPersonne(ligne: any): Personne {
  return { id: ligne.id, telephone: ligne.telephone, nom: ligne.nom, username: ligne.username };
}

export function trouverParTelephone(db: Database.Database, telephone: string): Personne | undefined {
  const ligne = db
    .prepare("SELECT id, telephone, nom, username FROM personnes WHERE telephone = ?")
    .get(telephone);
  return ligne ? ligneVersPersonne(ligne) : undefined;
}

export function trouverParId(db: Database.Database, id: PersonneId): Personne | undefined {
  const ligne = db.prepare("SELECT id, telephone, nom, username FROM personnes WHERE id = ?").get(id);
  return ligne ? ligneVersPersonne(ligne) : undefined;
}

export function estAdmin(db: Database.Database, id: PersonneId): boolean {
  const ligne = db.prepare("SELECT est_admin FROM personnes WHERE id = ?").get(id) as { est_admin: number } | undefined;
  return ligne?.est_admin === 1;
}

export function marquerAdmin(db: Database.Database, id: PersonneId): void {
  db.prepare("UPDATE personnes SET est_admin = 1 WHERE id = ?").run(id);
}

/** Vue de support pour l'admin — jamais de hash ni de réponse secrète. */
export function listerToutesPersonnes(db: Database.Database): PersonneAdmin[] {
  const lignes = db
    .prepare(
      "SELECT id, telephone, nom, username, cree_le, est_admin, recuperation_bloquee_jusqua FROM personnes ORDER BY cree_le",
    )
    .all() as {
    id: string;
    telephone: string;
    nom: string;
    username: string | null;
    cree_le: string;
    est_admin: number;
    recuperation_bloquee_jusqua: string | null;
  }[];
  return lignes.map((l) => ({
    id: l.id,
    telephone: l.telephone,
    nom: l.nom,
    username: l.username,
    creeLe: l.cree_le,
    estAdmin: l.est_admin === 1,
    bloqueeJusqua:
      l.recuperation_bloquee_jusqua && new Date(l.recuperation_bloquee_jusqua).getTime() > Date.now()
        ? l.recuperation_bloquee_jusqua
        : null,
  }));
}

/**
 * Réinitialisation par un admin — contourne volontairement la question secrète
 * (c'est tout le point : aider un ami qui l'a oubliée ou qui est bloqué).
 */
export function reinitialiserMotDePasseParAdmin(
  db: Database.Database,
  personneId: PersonneId,
  nouveauMotDePasse: string,
): void {
  if (nouveauMotDePasse.length < 8) {
    throw new MotDePasseInvalideError("Le mot de passe doit faire au moins 8 caractères");
  }
  const nouveauHash = hacherSecret(nouveauMotDePasse);
  db.prepare(
    "UPDATE personnes SET password_hash = ?, tentatives_recuperation = 0, recuperation_bloquee_jusqua = NULL WHERE id = ?",
  ).run(nouveauHash, personneId);
}

export function debloquerRecuperation(db: Database.Database, personneId: PersonneId): void {
  db.prepare("UPDATE personnes SET tentatives_recuperation = 0, recuperation_bloquee_jusqua = NULL WHERE id = ?").run(
    personneId,
  );
}

/** Correction par le support (coquille de nom, mauvais numéro, etc.) — mêmes règles d'unicité qu'à l'inscription. */
export function modifierPersonneParAdmin(
  db: Database.Database,
  personneId: PersonneId,
  args: { nom: string; telephone: string; username: string | null },
): void {
  if (!args.nom.trim() || !args.telephone.trim()) {
    throw new MotDePasseInvalideError("Le nom et le téléphone sont requis");
  }
  const telephonePrise = db
    .prepare("SELECT id FROM personnes WHERE telephone = ? AND id != ?")
    .get(args.telephone, personneId);
  if (telephonePrise) {
    throw new CompteExistantError("Ce numéro de téléphone est déjà utilisé par un autre compte");
  }
  if (args.username) {
    const usernamePris = db
      .prepare("SELECT id FROM personnes WHERE username = ? AND id != ?")
      .get(args.username, personneId);
    if (usernamePris) {
      throw new CompteExistantError("Ce nom d'utilisateur est déjà pris");
    }
  }
  db.prepare("UPDATE personnes SET nom = ?, telephone = ?, username = ? WHERE id = ?").run(
    args.nom,
    args.telephone,
    args.username,
    personneId,
  );
}

/**
 * Supprime un compte — au sens où la personne retrouve l'état « fantôme » :
 * identifiants et récupération effacés, sessions et abonnements push coupés.
 * Jamais de suppression de la ligne `personnes` elle-même : son id reste la clé
 * utilisée par toutes les dettes déjà notées avec elle (journal append-only,
 * livrable 3 §2), et l'autre partie doit continuer à voir son historique
 * correctement attribué. Si la personne revient, elle réclame le même profil
 * en se réinscrivant avec le même numéro (voir `creerCompte`).
 */
export function supprimerCompteParAdmin(db: Database.Database, personneId: PersonneId): void {
  db.prepare(
    `UPDATE personnes SET
       username = NULL,
       password_hash = NULL,
       question_secrete = NULL,
       reponse_secrete_hash = NULL,
       tentatives_recuperation = 0,
       recuperation_bloquee_jusqua = NULL,
       est_admin = 0
     WHERE id = ?`,
  ).run(personneId);
  db.prepare("DELETE FROM sessions WHERE personne_id = ?").run(personneId);
  db.prepare("DELETE FROM push_subscriptions WHERE personne_id = ?").run(personneId);
}

/**
 * Crée un contact « fantôme » (sans identifiants, ne peut pas se connecter) —
 * utilisé quand on invite quelqu'un qui n'a pas encore de compte. La personne
 * réclame ce profil plus tard en s'inscrivant avec le même numéro (voir `creerCompte`).
 */
export function creerOuRecupererPersonne(db: Database.Database, telephone: string, nom: string): Personne {
  const existante = trouverParTelephone(db, telephone);
  if (existante) return existante;
  const id = randomUUID();
  db.prepare(
    "INSERT INTO personnes (id, telephone, nom, username, password_hash, cree_le) VALUES (?, ?, ?, NULL, NULL, ?)",
  ).run(id, telephone, nom, new Date().toISOString());
  return { id, telephone, nom, username: null };
}

export function creerCompte(
  db: Database.Database,
  args: {
    telephone: string;
    nom: string;
    username: string;
    motDePasse: string;
    questionSecrete: string;
    reponseSecrete: string;
  },
): Personne {
  if (args.motDePasse.length < 8) {
    throw new MotDePasseInvalideError("Le mot de passe doit faire au moins 8 caractères");
  }
  if (!args.questionSecrete.trim() || !args.reponseSecrete.trim()) {
    throw new MotDePasseInvalideError("La question et la réponse de récupération sont requises");
  }
  const usernamePris = db.prepare("SELECT id FROM personnes WHERE username = ?").get(args.username);
  if (usernamePris) {
    throw new CompteExistantError("Ce nom d'utilisateur est déjà pris");
  }

  const hashMotDePasse = hacherSecret(args.motDePasse);
  const hashReponse = hacherSecret(normaliserReponse(args.reponseSecrete));
  const placeholder = trouverParTelephone(db, args.telephone);

  if (placeholder) {
    if (placeholder.username) {
      throw new CompteExistantError("Ce numéro a déjà un compte — connecte-toi plutôt");
    }
    // Un ami t'a déjà ajouté comme contact en notant une dette : on réclame ce profil.
    db.prepare(
      "UPDATE personnes SET nom = ?, username = ?, password_hash = ?, question_secrete = ?, reponse_secrete_hash = ? WHERE id = ?",
    ).run(args.nom, args.username, hashMotDePasse, args.questionSecrete, hashReponse, placeholder.id);
    return { id: placeholder.id, telephone: args.telephone, nom: args.nom, username: args.username };
  }

  const id = randomUUID();
  db.prepare(
    `INSERT INTO personnes (id, telephone, nom, username, password_hash, question_secrete, reponse_secrete_hash, cree_le)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, args.telephone, args.nom, args.username, hashMotDePasse, args.questionSecrete, hashReponse, new Date().toISOString());
  return { id, telephone: args.telephone, nom: args.nom, username: args.username };
}

export function verifierIdentifiants(
  db: Database.Database,
  username: string,
  motDePasse: string,
): Personne | undefined {
  const ligne = db
    .prepare("SELECT id, telephone, nom, username, password_hash FROM personnes WHERE username = ?")
    .get(username) as { id: string; telephone: string; nom: string; username: string; password_hash: string | null } | undefined;
  if (!ligne || !ligne.password_hash) return undefined;
  if (!secretCorrespond(motDePasse, ligne.password_hash)) return undefined;
  return { id: ligne.id, telephone: ligne.telephone, nom: ligne.nom, username: ligne.username };
}

/** Renvoie la question secrète d'un compte, pour l'afficher sur l'écran de récupération. */
export function trouverQuestionSecrete(db: Database.Database, username: string): string | undefined {
  const ligne = db
    .prepare("SELECT question_secrete FROM personnes WHERE username = ?")
    .get(username) as { question_secrete: string | null } | undefined;
  return ligne?.question_secrete ?? undefined;
}

export function reinitialiserMotDePasse(
  db: Database.Database,
  args: { username: string; reponseSecrete: string; nouveauMotDePasse: string },
): void {
  if (args.nouveauMotDePasse.length < 8) {
    throw new MotDePasseInvalideError("Le mot de passe doit faire au moins 8 caractères");
  }

  const ligne = db
    .prepare(
      "SELECT id, reponse_secrete_hash, tentatives_recuperation, recuperation_bloquee_jusqua FROM personnes WHERE username = ?",
    )
    .get(args.username) as
    | { id: string; reponse_secrete_hash: string | null; tentatives_recuperation: number; recuperation_bloquee_jusqua: string | null }
    | undefined;

  if (!ligne || !ligne.reponse_secrete_hash) {
    throw new CompteInconnuError("Aucun compte avec cet identifiant et cette question");
  }

  if (ligne.recuperation_bloquee_jusqua && new Date(ligne.recuperation_bloquee_jusqua).getTime() > Date.now()) {
    throw new TropDeTentativesError(
      "Trop de tentatives incorrectes — réessaie plus tard, ou demande à un ami de confirmer ton identité.",
    );
  }

  if (!secretCorrespond(normaliserReponse(args.reponseSecrete), ligne.reponse_secrete_hash)) {
    const tentatives = ligne.tentatives_recuperation + 1;
    if (tentatives >= MAX_TENTATIVES) {
      const bloqueeJusqua = new Date(Date.now() + DUREE_BLOCAGE_MS).toISOString();
      db.prepare(
        "UPDATE personnes SET tentatives_recuperation = 0, recuperation_bloquee_jusqua = ? WHERE id = ?",
      ).run(bloqueeJusqua, ligne.id);
      throw new TropDeTentativesError(
        "Trop de tentatives incorrectes — réessaie dans 15 minutes, ou demande à un ami de confirmer ton identité.",
      );
    }
    db.prepare("UPDATE personnes SET tentatives_recuperation = ? WHERE id = ?").run(tentatives, ligne.id);
    throw new ReponseIncorrecteError("Réponse incorrecte");
  }

  const nouveauHash = hacherSecret(args.nouveauMotDePasse);
  db.prepare(
    "UPDATE personnes SET password_hash = ?, tentatives_recuperation = 0, recuperation_bloquee_jusqua = NULL WHERE id = ?",
  ).run(nouveauHash, ligne.id);
}
