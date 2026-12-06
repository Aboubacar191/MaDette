import { Router } from "express";
import { randomBytes } from "node:crypto";
import type Database from "better-sqlite3";
import type { EventRecord } from "../../domain/types.js";
import { montant } from "../../domain/types.js";
import { annulerParAdmin, chargerDette, resoudreLitige, TransitionInvalideError } from "../../domain/stateMachine.js";
import { notifierPersonne } from "../../domain/notifications.js";
import {
  CompteExistantError,
  debloquerRecuperation,
  listerToutesPersonnes,
  modifierPersonneParAdmin,
  reinitialiserMotDePasseParAdmin,
  supprimerCompteParAdmin,
  trouverParId,
} from "../../domain/personnes.js";
import { exigerAdmin } from "../session.js";
import { escapeHtml, fmt, fmtHistDate, vueAdminComptes, vueAdminCompteDetail, vueAdminDettes, type MessageSupport } from "../views.js";

/** Tous les ids de dette où `personneId` est prêteur ou emprunteur ; sans argument, toutes les dettes. */
function detteIdsDe(db: Database.Database, personneId?: string): string[] {
  const propositions = db
    .prepare("SELECT dette_id, payload FROM events WHERE type = 'DETTE_PROPOSEE'")
    .all() as { dette_id: string; payload: string }[];
  const ids: string[] = [];
  for (const p of propositions) {
    const payload = JSON.parse(p.payload) as { preteurId: string; emprunteurId: string };
    if (!personneId || payload.preteurId === personneId || payload.emprunteurId === personneId) {
      ids.push(p.dette_id);
    }
  }
  return ids;
}

/** Phrase à la troisième personne (jamais "Tu" — l'admin n'est partie à aucune dette observée). */
function texteHistoriqueAdmin(e: EventRecord, nomDe: (id: string) => string): string {
  const auteur = escapeHtml(nomDe(e.auteurId));
  switch (e.type) {
    case "DETTE_PROPOSEE":
      return `${auteur} a proposé cet accord`;
    case "DETTE_CONFIRMEE":
      return `${auteur} a confirmé`;
    case "DETTE_CONTESTEE":
      return `${auteur} a contesté`;
    case "DETTE_ANNULEE":
      return e.payload.parAdmin ? "Annulée par le support" : `${auteur} a annulé la proposition`;
    case "CONTRE_PROPOSITION":
      return `${auteur} a proposé ${fmt(e.payload.montant as number)} FCFA`;
    case "CONTRE_PROPOSITION_ACCEPTEE":
      return `${auteur} a accepté le nouveau montant`;
    case "CONTRE_PROPOSITION_REFUSEE":
      return `${auteur} a refusé le nouveau montant`;
    case "REMBOURSEMENT_DECLARE":
      return `${auteur} a déclaré ${fmt(e.payload.montant as number)} FCFA remboursés`;
    case "REMBOURSEMENT_ANNULE":
      return `${auteur} a retiré une déclaration de remboursement`;
    case "REMBOURSEMENT_CONFIRME":
      return `${auteur} a confirmé la réception`;
    case "REMBOURSEMENT_CONTESTE":
      return `${auteur} a contesté un remboursement`;
    case "LITIGE_OUVERT":
      return "Désaccord signalé";
    case "LITIGE_RESOLU":
      return `${auteur} a indiqué que c'est réglé`;
    case "DETTE_PARDONNEE":
      return `${auteur} a pardonné cette dette`;
    case "DETTE_SOLDEE":
      return "Dette soldée";
    default:
      return e.type;
  }
}

function nomDeFabrique(db: Database.Database): (id: string) => string {
  const personnes = listerToutesPersonnes(db);
  return (id: string) => personnes.find((p) => p.id === id)?.nom ?? "inconnu";
}

function dettesDeAvecHistorique(db: Database.Database, personneId: string) {
  const nomDe = nomDeFabrique(db);
  return detteIdsDe(db, personneId)
    .map((id) => chargerDette(db, id))
    .map((d) => {
      const jeSuisPreteur = d.preteurId === personneId;
      const autreId = jeSuisPreteur ? d.emprunteurId : d.preteurId;
      return {
        id: d.id,
        autreNom: nomDe(autreId),
        role: jeSuisPreteur ? ("prêteur" as const) : ("emprunteur" as const),
        montant: d.capitalInitial as number,
        soldeRestant: d.soldeRestant as number,
        etat: d.etat,
        incoherenceCalcul: d.incoherenceCalcul,
        description: d.description,
        historique: d.evenements.map((e) => ({ texte: texteHistoriqueAdmin(e, nomDe), date: fmtHistDate(e.horodatage) })),
      };
    })
    .reverse();
}

function toutesLesDettes(db: Database.Database) {
  const nomDe = nomDeFabrique(db);
  return detteIdsDe(db)
    .map((id) => chargerDette(db, id))
    .map((d) => ({
      id: d.id,
      preteurNom: nomDe(d.preteurId),
      emprunteurNom: nomDe(d.emprunteurId),
      montant: d.capitalInitial as number,
      soldeRestant: d.soldeRestant as number,
      etat: d.etat,
      incoherenceCalcul: d.incoherenceCalcul,
      description: d.description,
    }))
    .reverse();
}

export function routesAdmin(db: Database.Database): Router {
  const r = Router();

  function envoyerDetailCompte(
    res: import("express").Response,
    moi: string,
    personneId: string,
    messageSupport?: MessageSupport,
  ) {
    const personne = listerToutesPersonnes(db).find((p) => p.id === personneId);
    if (!personne) {
      res.status(404).send("Compte introuvable");
      return;
    }
    res.send(
      vueAdminCompteDetail({
        personne,
        estMoi: personneId === moi,
        dettes: dettesDeAvecHistorique(db, personneId),
        ...(messageSupport ? { messageSupport } : {}),
      }),
    );
  }

  r.get("/admin", (req, res) => {
    const moi = exigerAdmin(db, req, res);
    if (!moi) return;
    res.redirect("/admin/comptes");
  });

  r.get("/admin/comptes", (req, res) => {
    const moi = exigerAdmin(db, req, res);
    if (!moi) return;
    res.send(vueAdminComptes({ personnes: listerToutesPersonnes(db) }));
  });

  r.get("/admin/comptes/:id", (req, res) => {
    const moi = exigerAdmin(db, req, res);
    if (!moi) return;
    envoyerDetailCompte(res, moi, req.params.id!);
  });

  r.post("/admin/comptes/:id/modifier", (req, res) => {
    const moi = exigerAdmin(db, req, res);
    if (!moi) return;
    const { nom, telephone, username } = req.body as Record<string, string>;
    try {
      modifierPersonneParAdmin(db, req.params.id!, { nom: nom ?? "", telephone: telephone ?? "", username: username?.trim() || null });
      res.redirect(`/admin/comptes/${req.params.id}`);
    } catch (e) {
      if (e instanceof CompteExistantError) {
        res.status(400).send(e.message);
      } else {
        throw e;
      }
    }
  });

  r.post("/admin/comptes/:id/reinitialiser-mot-de-passe", (req, res) => {
    const moi = exigerAdmin(db, req, res);
    if (!moi) return;
    const cible = trouverParId(db, req.params.id!);
    if (!cible) {
      res.status(404).send("Compte introuvable");
      return;
    }
    const nouveauMotDePasse = randomBytes(9).toString("base64url");
    reinitialiserMotDePasseParAdmin(db, cible.id, nouveauMotDePasse);
    envoyerDetailCompte(res, moi, cible.id, {
      titre: `Nouveau mot de passe pour ${cible.nom} (@${cible.username})`,
      texte: `${nouveauMotDePasse} — communique-le-lui directement, il ne sera plus jamais affiché.`,
    });
  });

  r.post("/admin/comptes/:id/debloquer-recuperation", (req, res) => {
    const moi = exigerAdmin(db, req, res);
    if (!moi) return;
    const cible = trouverParId(db, req.params.id!);
    if (!cible) {
      res.status(404).send("Compte introuvable");
      return;
    }
    debloquerRecuperation(db, cible.id);
    res.redirect(`/admin/comptes/${cible.id}`);
  });

  r.post("/admin/comptes/:id/supprimer", (req, res) => {
    const moi = exigerAdmin(db, req, res);
    if (!moi) return;
    if (req.params.id === moi) {
      res.status(400).send("Tu ne peux pas supprimer ton propre compte admin");
      return;
    }
    const cible = trouverParId(db, req.params.id!);
    if (!cible) {
      res.status(404).send("Compte introuvable");
      return;
    }
    supprimerCompteParAdmin(db, cible.id);
    envoyerDetailCompte(res, moi, cible.id, {
      titre: "Compte supprimé",
      texte: `${cible.nom} ne peut plus se connecter. Son historique de dettes reste visible par l'autre partie.`,
    });
  });

  r.get("/admin/dettes", (req, res) => {
    const moi = exigerAdmin(db, req, res);
    if (!moi) return;
    res.send(vueAdminDettes({ dettes: toutesLesDettes(db) }));
  });

  r.post("/admin/dettes/:id/annuler", (req, res) => {
    const moi = exigerAdmin(db, req, res);
    if (!moi) return;
    try {
      const d = chargerDette(db, req.params.id!);
      annulerParAdmin(db, req.params.id!, moi);
      const payload = { titre: "MaDette", corps: "Le support a annulé cette requête.", url: `/dettes/${req.params.id}` };
      notifierPersonne(db, d.preteurId, payload).catch(() => {});
      notifierPersonne(db, d.emprunteurId, payload).catch(() => {});
      res.send(
        vueAdminDettes({
          dettes: toutesLesDettes(db),
          messageSupport: { titre: "Requête annulée", texte: "Les deux parties ont été notifiées." },
        }),
      );
    } catch (e) {
      if (e instanceof TransitionInvalideError) {
        res.status(400).send(e.message);
      } else {
        throw e;
      }
    }
  });

  r.post("/admin/dettes/:id/corriger-montant", (req, res) => {
    const moi = exigerAdmin(db, req, res);
    if (!moi) return;
    const { nouveauMontant, retour } = req.body as Record<string, string>;
    try {
      resoudreLitige(db, req.params.id!, moi, montant(Number(nouveauMontant)));
      const d = chargerDette(db, req.params.id!);
      const payload = {
        titre: "MaDette",
        corps: "Le support a corrigé le montant de cette dette.",
        url: `/dettes/${req.params.id}`,
      };
      notifierPersonne(db, d.preteurId, payload).catch(() => {});
      notifierPersonne(db, d.emprunteurId, payload).catch(() => {});
      const messageSupport = { titre: "Dette corrigée", texte: "Le litige est résolu, les deux parties ont été notifiées." };
      if (retour) {
        envoyerDetailCompte(res, moi, retour, messageSupport);
      } else {
        res.send(vueAdminDettes({ dettes: toutesLesDettes(db), messageSupport }));
      }
    } catch (e) {
      if (e instanceof TransitionInvalideError) {
        res.status(400).send(e.message);
      } else {
        throw e;
      }
    }
  });

  return r;
}
