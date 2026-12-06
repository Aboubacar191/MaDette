import { Router } from "express";
import type Database from "better-sqlite3";
import { montant, type EventRecord, type PersonneId } from "../../domain/types.js";
import { creerOuRecupererPersonne, estAdmin } from "../../domain/personnes.js";
import {
  accepterContreProposition,
  annulerDette,
  annulerRemboursement,
  chargerDette,
  confirmerDette,
  confirmerRemboursement,
  contesterDetteSoldee,
  contesterEtProposer,
  contesterRemboursement,
  declarerRemboursement,
  pardonnerDette,
  proposerContreProposition,
  proposerDette,
  refuserContreProposition,
  resoudreLitige,
  TransitionInvalideError,
} from "../../domain/stateMachine.js";
import { genererRecap } from "../../domain/recap.js";
import { notifierPersonne } from "../../domain/notifications.js";
import { exigerConnexion } from "../session.js";
import {
  escapeHtml,
  fmt,
  fmtHistDate,
  vueDashboard,
  vueDette,
  vueNoterRemboursement,
  vueNouvelleDette,
  vueRecap,
  vueVerifierAccord,
} from "../views.js";

function nomDe(db: Database.Database, id: PersonneId): string {
  const ligne = db.prepare("SELECT nom FROM personnes WHERE id = ?").get(id) as { nom: string } | undefined;
  return ligne?.nom ?? "inconnu";
}

function telephoneDe(db: Database.Database, id: PersonneId): string {
  const ligne = db.prepare("SELECT telephone FROM personnes WHERE id = ?").get(id) as { telephone: string } | undefined;
  return ligne?.telephone ?? "";
}

/**
 * Format approximatif pour un lien wa.me (indicatif +225 Côte d'Ivoire).
 * À affiner si l'app est utilisée avec d'autres indicatifs.
 */
function versWhatsapp(telephone: string): string {
  const chiffres = telephone.replace(/\D/g, "");
  if (chiffres.startsWith("225")) return chiffres;
  if (chiffres.startsWith("0")) return "225" + chiffres.slice(1);
  return "225" + chiffres;
}

/** Phrase courte à la première personne pour l'historique (livrable "Détail de l'accord"). */
function actionTexte(e: EventRecord, moi: PersonneId, autreNom: string): string {
  const estMoi = e.auteurId === moi;
  const sujet = estMoi ? "Tu" : escapeHtml(autreNom);
  const a = estMoi ? "as" : "a";
  switch (e.type) {
    case "DETTE_PROPOSEE":
      return `${sujet} ${a} proposé cet accord`;
    case "DETTE_CONFIRMEE":
      return `${sujet} ${a} confirmé`;
    case "DETTE_CONTESTEE":
      return `${sujet} ${a} contesté`;
    case "DETTE_ANNULEE":
      return `${sujet} ${a} annulé la proposition`;
    case "CONTRE_PROPOSITION":
      return `${sujet} ${a} proposé ${fmt(e.payload.montant as number)} FCFA`;
    case "CONTRE_PROPOSITION_ACCEPTEE":
      return `${sujet} ${a} accepté le nouveau montant`;
    case "CONTRE_PROPOSITION_REFUSEE":
      return `${sujet} ${a} refusé le nouveau montant`;
    case "REMBOURSEMENT_DECLARE":
      return `${sujet} ${a} déclaré ${fmt(e.payload.montant as number)} FCFA remboursés`;
    case "REMBOURSEMENT_ANNULE":
      return `${sujet} ${a} retiré une déclaration de remboursement`;
    case "REMBOURSEMENT_CONFIRME":
      return `${sujet} ${a} confirmé la réception`;
    case "REMBOURSEMENT_CONTESTE":
      return `${sujet} ${a} contesté un remboursement`;
    case "LITIGE_OUVERT":
      return `Désaccord signalé`;
    case "LITIGE_RESOLU":
      return `${sujet} ${a} indiqué que c'est réglé`;
    case "DETTE_PARDONNEE":
      return `${sujet} ${a} pardonné cette dette`;
    case "DETTE_SOLDEE":
      return `Dette soldée`;
    default:
      return e.type;
  }
}

/** Retrouve toutes les dettes (livrable 3) où `moi` est prêteur ou emprunteur. */
function dettesDe(db: Database.Database, moi: PersonneId) {
  const propositions = db
    .prepare("SELECT dette_id, payload FROM events WHERE type = 'DETTE_PROPOSEE'")
    .all() as { dette_id: string; payload: string }[];
  const detteIds: string[] = [];
  for (const p of propositions) {
    const payload = JSON.parse(p.payload) as { preteurId: string; emprunteurId: string };
    if (payload.preteurId === moi || payload.emprunteurId === moi) {
      detteIds.push(p.dette_id);
    }
  }
  return detteIds.map((id) => chargerDette(db, id));
}

/** Carnet de contacts implicite : tous les amis avec qui `moi` a déjà noté une dette. */
function mesAmis(db: Database.Database, moi: PersonneId): { id: string; nom: string }[] {
  const ids = new Set<string>();
  for (const d of dettesDe(db, moi)) ids.add(d.preteurId === moi ? d.emprunteurId : d.preteurId);
  return Array.from(ids).map((id) => ({ id, nom: nomDe(db, id) }));
}

/** Base publique utilisée pour construire des liens cliquables depuis WhatsApp. */
const BASE_URL = process.env.MADETTE_BASE_URL ?? "http://localhost:3000";

/**
 * Notifie l'autre partie d'une dette (jamais `moi`, l'auteur de l'action).
 * Fire-and-forget : `notifierPersonne` avale déjà ses propres erreurs réseau.
 */
function notifierAutrePartie(db: Database.Database, detteId: string, moi: PersonneId, corps: string): void {
  const d = chargerDette(db, detteId);
  const autreId = d.preteurId === moi ? d.emprunteurId : d.preteurId;
  notifierPersonne(db, autreId, { titre: "MaDette", corps, url: `/dettes/${detteId}` }).catch(() => {});
}

export function routesDettes(db: Database.Database): Router {
  const r = Router();

  r.get("/tableau-de-bord", (req, res) => {
    const moi = exigerConnexion(db, req, res);
    if (!moi) return;
    const mesDettes = dettesDe(db, moi);

    let totalOnMeDoit = 0;
    let totalJeDois = 0;
    let accordsConfirmes = 0;
    const aConfirmer: {
      detteId: string;
      autreNom: string;
      montant: number;
      description: string;
      sousTitre: string;
    }[] = [];
    const accords: { id: string; autreNom: string; description: string; soldeAffiche: number }[] = [];

    for (const d of mesDettes) {
      const jeSuisPreteur = d.preteurId === moi;
      const autreId = jeSuisPreteur ? d.emprunteurId : d.preteurId;
      const autreNom = nomDe(db, autreId);
      const soldeAffiche = jeSuisPreteur ? (d.soldeRestant as number) : -(d.soldeRestant as number);
      const proposeur = d.evenements[0]!.auteurId;

      if (d.etat === "PROPOSEE") {
        if (proposeur !== moi) {
          aConfirmer.push({
            detteId: d.id,
            autreNom,
            montant: d.capitalInitial as number,
            description: d.description,
            sousTitre: "Pas encore compté dans les totaux",
          });
        }
        continue;
      }
      if (d.etat === "CONTESTEE" || d.etat === "ANNULEE") continue;

      const dernier = d.evenements[d.evenements.length - 1]!;
      if (dernier.type === "CONTRE_PROPOSITION" && dernier.auteurId !== moi) {
        aConfirmer.push({
          detteId: d.id,
          autreNom,
          montant: dernier.payload.montant as number,
          description: d.description,
          sousTitre: "Nouvelle proposition de montant à vérifier",
        });
        continue;
      }
      if (d.etat === "ACTIVE" && jeSuisPreteur) {
        const confirmesOuContestes = new Set(
          d.evenements
            .filter((e) => e.type === "REMBOURSEMENT_CONFIRME" || e.type === "REMBOURSEMENT_CONTESTE")
            .map((e) => e.payload.evenementCibleId as string),
        );
        const annules = new Set(
          d.evenements.filter((e) => e.type === "REMBOURSEMENT_ANNULE").map((e) => e.payload.evenementCibleId as string),
        );
        const enAttente = d.evenements.find(
          (e) => e.type === "REMBOURSEMENT_DECLARE" && !confirmesOuContestes.has(e.id) && !annules.has(e.id),
        );
        if (enAttente) {
          aConfirmer.push({
            detteId: d.id,
            autreNom,
            montant: enAttente.payload.montant as number,
            description: d.description,
            sousTitre: "Remboursement déclaré à confirmer",
          });
          continue;
        }
      }

      if (d.etat === "ACTIVE" || d.etat === "SOLDEE") accordsConfirmes++;
      if (soldeAffiche > 0) totalOnMeDoit += soldeAffiche;
      else if (soldeAffiche < 0) totalJeDois += -soldeAffiche;
      accords.push({ id: d.id, autreNom, description: d.description, soldeAffiche });
    }

    res.send(
      vueDashboard({
        nomPersonne: nomDe(db, moi),
        totalOnMeDoit,
        totalJeDois,
        accordsConfirmes,
        aConfirmer,
        accords,
        estAdmin: estAdmin(db, moi),
      }),
    );
  });

  r.get("/dettes/nouvelle", (req, res) => {
    const moi = exigerConnexion(db, req, res);
    if (!moi) return;
    res.send(vueNouvelleDette(mesAmis(db, moi)));
  });

  r.post("/dettes", (req, res) => {
    const moi = exigerConnexion(db, req, res);
    if (!moi) return;
    const { qui, role, telephoneAutre, montant: montantStr, description, dateRetourPrevu } = req.body as Record<
      string,
      string
    >;
    const nomSaisi = (qui ?? "").trim();
    if (!nomSaisi) {
      res.status(400).send("Le nom de l'autre personne est requis");
      return;
    }
    const amiConnu = mesAmis(db, moi).find(
      (a) => a.nom.localeCompare(nomSaisi, "fr", { sensitivity: "base" }) === 0,
    );

    let autreId: string;
    if (amiConnu) {
      autreId = amiConnu.id;
    } else {
      const telephone = (telephoneAutre ?? "").trim();
      if (!telephone) {
        res.status(400).send("Numéro de téléphone requis pour un nouveau contact");
        return;
      }
      autreId = creerOuRecupererPersonne(db, telephone, nomSaisi).id;
    }

    const preteurId = role === "preteur" ? moi : autreId;
    const emprunteurId = role === "preteur" ? autreId : moi;

    try {
      const detteId = proposerDette(db, {
        auteurId: moi,
        preteurId,
        emprunteurId,
        montant: montant(Number(montantStr)),
        description: description || "",
        dateRetourPrevu: dateRetourPrevu || undefined,
      });
      notifierAutrePartie(db, detteId, moi, `${nomDe(db, moi)} a proposé un accord avec toi sur MaDette`);
      res.redirect(`/dettes/${detteId}`);
    } catch (e) {
      res.status(400).send(String((e as Error).message));
    }
  });

  r.get("/dettes/:id", (req, res) => {
    const moi = exigerConnexion(db, req, res);
    if (!moi) return;
    const d = chargerDette(db, req.params.id!);
    const jeSuisPreteur = d.preteurId === moi;
    const autreId = jeSuisPreteur ? d.emprunteurId : d.preteurId;
    const proposeur = d.evenements[0]!.auteurId;

    if (d.etat === "PROPOSEE" && proposeur !== moi) {
      res.send(
        vueVerifierAccord({
          id: d.id,
          autreNom: nomDe(db, autreId),
          montant: d.capitalInitial as number,
          description: d.description,
          jeDoisALautre: !jeSuisPreteur,
          proposePar: nomDe(db, proposeur),
          recuLe: new Date(d.evenements[0]!.horodatage).toLocaleString("fr-FR"),
        }),
      );
      return;
    }

    const remboursementsEnAttente: { id: string; montant: number; jEnSuisLAuteur: boolean }[] = [];
    const confirmesOuContestes = new Set(
      d.evenements
        .filter((e) => e.type === "REMBOURSEMENT_CONFIRME" || e.type === "REMBOURSEMENT_CONTESTE")
        .map((e) => e.payload.evenementCibleId as string),
    );
    const annules = new Set(
      d.evenements
        .filter((e) => e.type === "REMBOURSEMENT_ANNULE")
        .map((e) => e.payload.evenementCibleId as string),
    );
    for (const e of d.evenements) {
      if (e.type === "REMBOURSEMENT_DECLARE" && !confirmesOuContestes.has(e.id) && !annules.has(e.id)) {
        remboursementsEnAttente.push({
          id: e.id,
          montant: e.payload.montant as number,
          jEnSuisLAuteur: e.auteurId === moi,
        });
      }
    }

    let propositionEnCours: { montant: number; jEnSuisLAuteur: boolean } | undefined;
    const dernier = d.evenements[d.evenements.length - 1]!;
    if (dernier.type === "CONTRE_PROPOSITION") {
      propositionEnCours = {
        montant: dernier.payload.montant as number,
        jEnSuisLAuteur: dernier.auteurId === moi,
      };
    }

    const soldeAffiche = jeSuisPreteur ? (d.soldeRestant as number) : -(d.soldeRestant as number);
    const autreNom = nomDe(db, autreId);
    const lienRappelWhatsapp =
      d.etat === "ACTIVE" && soldeAffiche > 0
        ? `https://wa.me/${versWhatsapp(telephoneDe(db, autreId))}?text=${encodeURIComponent(
            `Petit rappel : tu me dois encore ${fmt(soldeAffiche)} FCFA` +
              (d.description ? ` pour "${d.description}"` : "") +
              ` — à noter sur MaDette : ${BASE_URL}/dettes/${d.id}`,
          )}`
        : undefined;
    const lienInvitationWhatsapp =
      d.etat === "PROPOSEE" && proposeur === moi
        ? `https://wa.me/${versWhatsapp(telephoneDe(db, autreId))}?text=${encodeURIComponent(
            `${nomDe(db, moi)} a noté un accord avec toi sur MaDette (${fmt(d.capitalInitial as number)} FCFA)` +
              (d.description ? ` pour "${d.description}"` : "") +
              `. Vérifie et réponds : ${BASE_URL}/dettes/${d.id}`,
          )}`
        : undefined;

    res.send(
      vueDette({
        id: d.id,
        moi,
        autre: autreNom,
        etat: d.etat,
        description: d.description,
        dateRetourPrevu: d.dateRetourPrevu,
        soldeRestant: d.soldeRestant as number,
        soldeAffiche,
        jeSuisPreteur,
        jeSuisProposeur: proposeur === moi,
        incoherenceCalcul: d.incoherenceCalcul,
        lienRappelWhatsapp,
        lienInvitationWhatsapp,
        propositionEnCours,
        remboursementsEnAttente,
        historique: d.evenements.map((e) => ({
          titre: actionTexte(e, moi, autreNom),
          date: fmtHistDate(e.horodatage),
        })),
      }),
    );
  });

  r.get("/dettes/:id/remboursements/nouveau", (req, res) => {
    const moi = exigerConnexion(db, req, res);
    if (!moi) return;
    const d = chargerDette(db, req.params.id!);
    const autreId = d.preteurId === moi ? d.emprunteurId : d.preteurId;
    res.send(vueNoterRemboursement({ id: d.id, autreNom: nomDe(db, autreId), soldeRestant: d.soldeRestant as number }));
  });

  r.post("/dettes/:id/contre-proposition", (req, res) => {
    const moi = exigerConnexion(db, req, res);
    if (!moi) return;
    try {
      proposerContreProposition(db, req.params.id!, moi, montant(Number((req.body as Record<string, string>).montant)));
      notifierAutrePartie(db, req.params.id!, moi, `${nomDe(db, moi)} a proposé un nouveau montant`);
      res.redirect(`/dettes/${req.params.id}`);
    } catch (e) {
      res.status(400).send(String((e as Error).message));
    }
  });

  function action(
    chemin: string,
    gestionnaire: (db: Database.Database, detteId: string, moi: PersonneId, body: Record<string, string>) => void,
    messageNotification?: (moi: PersonneId) => string,
  ) {
    r.post(`/dettes/:id/${chemin}`, (req, res) => {
      const moi = exigerConnexion(db, req, res);
      if (!moi) return;
      try {
        gestionnaire(db, req.params.id!, moi, req.body as Record<string, string>);
        if (messageNotification) {
          notifierAutrePartie(db, req.params.id!, moi, messageNotification(moi));
        }
        res.redirect(`/dettes/${req.params.id}`);
      } catch (e) {
        if (e instanceof TransitionInvalideError) {
          res.status(400).send(e.message);
        } else {
          throw e;
        }
      }
    });
  }

  action(
    "confirmer",
    (db, id, moi) => confirmerDette(db, id, moi),
    (moi) => `${nomDe(db, moi)} a confirmé votre accord`,
  );
  action(
    "contester",
    (db, id, moi, b) => {
      const montantPropose = b.montant && b.montant.trim() !== "" ? montant(Number(b.montant)) : undefined;
      contesterEtProposer(db, id, moi, b.motif ?? "", montantPropose);
    },
    (moi) => `${nomDe(db, moi)} a contesté votre accord`,
  );
  action(
    "annuler",
    (db, id, moi) => annulerDette(db, id, moi),
    (moi) => `${nomDe(db, moi)} a annulé la proposition`,
  );
  action(
    "contre-proposition/accepter",
    (db, id, moi) => accepterContreProposition(db, id, moi),
    (moi) => `${nomDe(db, moi)} a accepté le nouveau montant`,
  );
  action(
    "contre-proposition/refuser",
    (db, id, moi, b) => refuserContreProposition(db, id, moi, b.motif ?? ""),
    (moi) => `${nomDe(db, moi)} a refusé le nouveau montant`,
  );
  action(
    "pardonner",
    (db, id, moi) => pardonnerDette(db, id, moi),
    (moi) => `${nomDe(db, moi)} t'a pardonné cette dette`,
  );
  action(
    "litige/resoudre",
    (db, id, moi) => resoudreLitige(db, id, moi),
    (moi) => `${nomDe(db, moi)} indique que le désaccord est réglé`,
  );
  action(
    "contester-soldee",
    (db, id, moi, b) => contesterDetteSoldee(db, id, moi, b.motif ?? ""),
    (moi) => `${nomDe(db, moi)} conteste une dette pourtant soldée`,
  );

  r.post("/dettes/:id/remboursements", (req, res) => {
    const moi = exigerConnexion(db, req, res);
    if (!moi) return;
    const { montant: m, moyen, referenceMobileMoney } = req.body as Record<string, string>;
    try {
      declarerRemboursement(db, req.params.id!, moi, montant(Number(m)), moyen || "espèces", referenceMobileMoney);
      notifierAutrePartie(db, req.params.id!, moi, `${nomDe(db, moi)} a déclaré un remboursement de ${fmt(montant(Number(m)))} FCFA`);
      res.redirect(`/dettes/${req.params.id}`);
    } catch (e) {
      res.status(400).send(String((e as Error).message));
    }
  });

  r.post("/dettes/:id/remboursements/:eventId/confirmer", (req, res) => {
    const moi = exigerConnexion(db, req, res);
    if (!moi) return;
    try {
      confirmerRemboursement(db, req.params.id!, moi, req.params.eventId!);
      notifierAutrePartie(db, req.params.id!, moi, `${nomDe(db, moi)} a confirmé la réception du remboursement`);
      res.redirect(`/dettes/${req.params.id}`);
    } catch (e) {
      if (e instanceof TransitionInvalideError) {
        res.status(400).send(e.message);
      } else {
        throw e;
      }
    }
  });
  r.post("/dettes/:id/remboursements/:eventId/contester", (req, res) => {
    const moi = exigerConnexion(db, req, res);
    if (!moi) return;
    try {
      contesterRemboursement(db, req.params.id!, moi, req.params.eventId!, (req.body as Record<string, string>).motif ?? "");
      notifierAutrePartie(db, req.params.id!, moi, `${nomDe(db, moi)} a contesté un remboursement déclaré`);
      res.redirect(`/dettes/${req.params.id}`);
    } catch (e) {
      if (e instanceof TransitionInvalideError) {
        res.status(400).send(e.message);
      } else {
        throw e;
      }
    }
  });
  r.post("/dettes/:id/remboursements/:eventId/annuler", (req, res) => {
    const moi = exigerConnexion(db, req, res);
    if (!moi) return;
    try {
      annulerRemboursement(db, req.params.id!, moi, req.params.eventId!);
      notifierAutrePartie(db, req.params.id!, moi, `${nomDe(db, moi)} a retiré une déclaration de remboursement`);
      res.redirect(`/dettes/${req.params.id}`);
    } catch (e) {
      if (e instanceof TransitionInvalideError) {
        res.status(400).send(e.message);
      } else {
        throw e;
      }
    }
  });

  r.get("/dettes/:id/export", (req, res) => {
    const moi = exigerConnexion(db, req, res);
    if (!moi) return;
    const d = chargerDette(db, req.params.id!);
    const noms: Record<string, string> = {
      [d.preteurId]: nomDe(db, d.preteurId),
      [d.emprunteurId]: nomDe(db, d.emprunteurId),
    };
    const recap = genererRecap(d, noms);
    res.send(vueRecap(recap));
  });

  return r;
}
