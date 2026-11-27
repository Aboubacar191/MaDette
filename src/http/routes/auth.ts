import { Router } from "express";
import type Database from "better-sqlite3";
import {
  CompteExistantError,
  CompteInconnuError,
  MotDePasseInvalideError,
  ReponseIncorrecteError,
  TropDeTentativesError,
  creerCompte,
  reinitialiserMotDePasse,
  trouverQuestionSecrete,
  verifierIdentifiants,
} from "../../domain/personnes.js";
import { ouvrirSession } from "../session.js";
import {
  vueConnexion,
  vueInscription,
  vueMotDePasseOublie,
  vueReinitialiserMotDePasse,
} from "../views.js";

export function routesAuth(db: Database.Database): Router {
  const r = Router();

  r.get("/inscription", (req, res) => {
    const retour = typeof req.query.retour === "string" ? req.query.retour : "";
    res.send(vueInscription(undefined, retour));
  });

  r.post("/inscription", (req, res) => {
    const { nom, telephone, username, motDePasse, motDePasseConfirmation, questionSecrete, reponseSecrete, retour } =
      req.body as Record<string, string>;
    if (!nom || !telephone || !username || !motDePasse || !questionSecrete || !reponseSecrete) {
      res.send(vueInscription("Tous les champs sont requis", retour));
      return;
    }
    if (motDePasse !== motDePasseConfirmation) {
      res.send(vueInscription("Les deux mots de passe ne correspondent pas", retour));
      return;
    }
    try {
      const personne = creerCompte(db, { nom, telephone, username, motDePasse, questionSecrete, reponseSecrete });
      ouvrirSession(db, res, personne.id);
      res.redirect(retour || "/tableau-de-bord");
    } catch (e) {
      if (e instanceof CompteExistantError || e instanceof MotDePasseInvalideError) {
        res.send(vueInscription(e.message, retour));
      } else {
        throw e;
      }
    }
  });

  r.get("/connexion", (req, res) => {
    const retour = typeof req.query.retour === "string" ? req.query.retour : "";
    res.send(vueConnexion(undefined, retour));
  });

  r.post("/connexion", (req, res) => {
    const { username, motDePasse, retour } = req.body as Record<string, string>;
    const personne = verifierIdentifiants(db, username ?? "", motDePasse ?? "");
    if (!personne) {
      res.send(vueConnexion("Identifiant ou mot de passe incorrect", retour));
      return;
    }
    ouvrirSession(db, res, personne.id);
    res.redirect(retour || "/tableau-de-bord");
  });

  r.get("/deconnexion", (req, res) => {
    const token = req.cookies?.madette_session;
    if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    res.clearCookie("madette_session");
    res.redirect("/connexion");
  });

  // --- Récupération par question personnelle (pas de SMS, pas d'email) ---

  r.get("/mot-de-passe-oublie", (_req, res) => {
    res.send(vueMotDePasseOublie());
  });

  r.post("/mot-de-passe-oublie", (req, res) => {
    const username = (req.body as Record<string, string>).username ?? "";
    const question = trouverQuestionSecrete(db, username);
    if (!question) {
      res.send(vueMotDePasseOublie("Aucun compte avec cet identifiant"));
      return;
    }
    res.send(vueReinitialiserMotDePasse(username, question));
  });

  r.get("/mot-de-passe-oublie/reinitialiser", (req, res) => {
    const username = typeof req.query.username === "string" ? req.query.username : "";
    const question = trouverQuestionSecrete(db, username);
    if (!question) {
      res.redirect("/mot-de-passe-oublie");
      return;
    }
    res.send(vueReinitialiserMotDePasse(username, question));
  });

  r.post("/mot-de-passe-oublie/reinitialiser", (req, res) => {
    const corps = req.body as Record<string, string>;
    const username = corps.username ?? "";
    const reponse = corps.reponse ?? "";
    const motDePasse = corps.motDePasse ?? "";
    const motDePasseConfirmation = corps.motDePasseConfirmation ?? "";
    const question = trouverQuestionSecrete(db, username);
    if (!question) {
      res.redirect("/mot-de-passe-oublie");
      return;
    }
    if (motDePasse !== motDePasseConfirmation) {
      res.send(vueReinitialiserMotDePasse(username, question, "Les deux mots de passe ne correspondent pas"));
      return;
    }
    try {
      reinitialiserMotDePasse(db, { username, reponseSecrete: reponse, nouveauMotDePasse: motDePasse });
      const personne = verifierIdentifiants(db, username, motDePasse);
      if (personne) ouvrirSession(db, res, personne.id);
      res.redirect("/tableau-de-bord");
    } catch (e) {
      if (
        e instanceof CompteInconnuError ||
        e instanceof ReponseIncorrecteError ||
        e instanceof TropDeTentativesError ||
        e instanceof MotDePasseInvalideError
      ) {
        res.send(vueReinitialiserMotDePasse(username, question, e.message));
      } else {
        throw e;
      }
    }
  });

  return r;
}
