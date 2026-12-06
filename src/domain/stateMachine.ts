// Machine à états de la dette — V1 (livrable 3), remboursements et pardon (livrable 6).
// Règle d'or : aucune commande ne modifie un champ en place ; chaque commande
// valide une garde puis ajoute UN événement (ou deux, pour les transitions
// automatiques comme "solde atteint zéro" ou "remboursement contesté ouvre un litige").

import type Database from "better-sqlite3";
import { ajouterEvenement, listerEvenementsDette } from "./events.js";
import { soldeDette } from "./moteurCalcul.js";
import { montant, type DetteEtat, type DetteId, type DetteView, type EventRecord, type Montant, type PersonneId } from "./types.js";

export class TransitionInvalideError extends Error {}

// ---------------------------------------------------------------------------
// Dérivation de l'état courant par rejeu (jamais stocké, livrable 3 invariant 1)
// ---------------------------------------------------------------------------

interface PropositionEnCours {
  auteurId: PersonneId;
  montant: Montant;
}

export function deriveDette(detteId: DetteId, evenements: EventRecord[]): DetteView {
  let etat: DetteEtat | undefined;
  let preteurId = "";
  let emprunteurId = "";
  let description = "";
  let dateRetourPrevu: string | null = null;
  let capitalReference = montant(0);
  let proposeurId = "";
  let pardonnee = false;
  let propositionEnCours: PropositionEnCours | undefined;
  const enAttente = new Map<string, Montant>(); // id événement de déclaration -> montant
  const confirmes: Montant[] = [];

  for (const e of evenements) {
    switch (e.type) {
      case "DETTE_PROPOSEE": {
        preteurId = e.payload.preteurId as string;
        emprunteurId = e.payload.emprunteurId as string;
        description = (e.payload.description as string) ?? "";
        dateRetourPrevu = (e.payload.dateRetourPrevu as string | null) ?? null;
        capitalReference = montant(e.payload.montant as number);
        proposeurId = e.auteurId;
        etat = "PROPOSEE";
        break;
      }
      case "DETTE_CONFIRMEE":
        etat = "ACTIVE";
        break;
      case "DETTE_CONTESTEE":
        etat = "CONTESTEE";
        break;
      case "DETTE_ANNULEE":
        etat = "ANNULEE";
        break;
      case "CONTRE_PROPOSITION":
        propositionEnCours = {
          auteurId: e.auteurId,
          montant: montant(e.payload.montant as number),
        };
        break;
      case "CONTRE_PROPOSITION_ACCEPTEE":
        if (propositionEnCours) capitalReference = propositionEnCours.montant;
        propositionEnCours = undefined;
        etat = "ACTIVE";
        break;
      case "CONTRE_PROPOSITION_REFUSEE":
        propositionEnCours = undefined;
        break;
      case "REMBOURSEMENT_DECLARE":
        enAttente.set(e.id, montant(e.payload.montant as number));
        break;
      case "REMBOURSEMENT_ANNULE":
        enAttente.delete(e.payload.evenementCibleId as string);
        break;
      case "REMBOURSEMENT_CONFIRME": {
        const cibleId = e.payload.evenementCibleId as string;
        const m = enAttente.get(cibleId);
        if (m !== undefined) {
          confirmes.push(m);
          enAttente.delete(cibleId);
        }
        break;
      }
      case "REMBOURSEMENT_CONTESTE":
        enAttente.delete(e.payload.evenementCibleId as string);
        break;
      case "LITIGE_OUVERT":
        etat = "LITIGE";
        break;
      case "LITIGE_RESOLU":
        if (typeof e.payload.nouveauMontant === "number") {
          capitalReference = montant(e.payload.nouveauMontant);
        }
        etat = "ACTIVE";
        break;
      case "DETTE_PARDONNEE":
        pardonnee = true;
        etat = "SOLDEE";
        break;
      case "DETTE_SOLDEE":
        etat = "SOLDEE";
        break;
    }
  }

  // Un événement déjà dans le journal (append-only, impossible à corriger a posteriori)
  // peut, en théorie, avoir échappé à un garde-fou introduit après coup et rendre le
  // solde incohérent. Plutôt que de laisser planter CHAQUE page qui charge cette dette
  // (tableau de bord des deux parties inclus), on bascule en LITIGE avec solde à zéro —
  // jamais de chiffre faux affiché — en attendant une correction par le support (admin).
  let soldeRestant: Montant;
  let incoherenceCalcul = false;
  if (pardonnee) {
    soldeRestant = montant(0);
  } else {
    try {
      soldeRestant = soldeDette(capitalReference, confirmes);
    } catch {
      soldeRestant = montant(0);
      incoherenceCalcul = true;
      etat = "LITIGE";
    }
  }
  const remboursementsEnAttente = montant(
    Array.from(enAttente.values()).reduce((a, b) => a + b, 0),
  );

  return {
    id: detteId,
    preteurId,
    emprunteurId,
    capitalInitial: capitalReference,
    description,
    dateRetourPrevu,
    etat: etat ?? "PROPOSEE",
    soldeRestant,
    remboursementsEnAttente,
    incoherenceCalcul,
    evenements,
  };
}

export function chargerDette(db: Database.Database, detteId: DetteId): DetteView {
  const evenements = listerEvenementsDette(db, detteId);
  if (evenements.length === 0) {
    throw new TransitionInvalideError(`Dette inconnue : ${detteId}`);
  }
  return deriveDette(detteId, evenements);
}

function autrePartie(d: DetteView, auteurId: PersonneId): PersonneId {
  if (auteurId === d.preteurId) return d.emprunteurId;
  if (auteurId === d.emprunteurId) return d.preteurId;
  throw new TransitionInvalideError(`${auteurId} n'est ni le prêteur ni l'emprunteur de cette dette`);
}

// ---------------------------------------------------------------------------
// Commandes — création
// ---------------------------------------------------------------------------

import { randomUUID } from "node:crypto";

export function proposerDette(
  db: Database.Database,
  args: {
    auteurId: PersonneId;
    preteurId: PersonneId;
    emprunteurId: PersonneId;
    montant: Montant;
    description: string;
    dateRetourPrevu?: string | undefined;
  },
): DetteId {
  if (args.auteurId !== args.preteurId && args.auteurId !== args.emprunteurId) {
    throw new TransitionInvalideError("L'auteur doit être le prêteur ou l'emprunteur déclaré");
  }
  if ((args.montant as number) <= 0) {
    throw new TransitionInvalideError("Le montant doit être strictement positif");
  }
  const detteId = randomUUID();
  ajouterEvenement(db, {
    detteId,
    type: "DETTE_PROPOSEE",
    auteurId: args.auteurId,
    payload: {
      preteurId: args.preteurId,
      emprunteurId: args.emprunteurId,
      montant: args.montant,
      description: args.description,
      dateRetourPrevu: args.dateRetourPrevu || null,
    },
  });
  return detteId;
}

function exigerEtat(d: DetteView, etats: DetteEtat[], action: string) {
  if (!etats.includes(d.etat)) {
    throw new TransitionInvalideError(
      `${action} impossible depuis l'état ${d.etat} (requis : ${etats.join(", ")})`,
    );
  }
}

// ---------------------------------------------------------------------------
// Commandes — proposition initiale
// ---------------------------------------------------------------------------

export function confirmerDette(db: Database.Database, detteId: DetteId, auteurId: PersonneId) {
  const d = chargerDette(db, detteId);
  exigerEtat(d, ["PROPOSEE"], "Confirmer la dette");
  const proposeur = d.evenements[0]!.auteurId;
  if (auteurId === proposeur) {
    throw new TransitionInvalideError("L'auteur de la proposition ne peut pas se confirmer lui-même");
  }
  ajouterEvenement(db, { detteId, type: "DETTE_CONFIRMEE", auteurId, payload: {} });
}

export function contesterDette(
  db: Database.Database,
  detteId: DetteId,
  auteurId: PersonneId,
  motif: string,
) {
  const d = chargerDette(db, detteId);
  exigerEtat(d, ["PROPOSEE"], "Contester la dette");
  ajouterEvenement(db, { detteId, type: "DETTE_CONTESTEE", auteurId, payload: { motif } });
}

/**
 * Contester et, dans la foulée, avancer son propre montant — fusionne en une
 * seule action ce qui demandait sinon deux allers-retours (contester, puis
 * revenir proposer un chiffre). `nouveauMontant` reste facultatif : on peut
 * toujours juste contester sans encore savoir quoi proposer.
 */
export function contesterEtProposer(
  db: Database.Database,
  detteId: DetteId,
  auteurId: PersonneId,
  motif: string,
  nouveauMontant?: Montant,
) {
  contesterDette(db, detteId, auteurId, motif);
  if (nouveauMontant !== undefined) {
    proposerContreProposition(db, detteId, auteurId, nouveauMontant);
  }
}

export function annulerDette(db: Database.Database, detteId: DetteId, auteurId: PersonneId) {
  const d = chargerDette(db, detteId);
  exigerEtat(d, ["PROPOSEE", "CONTESTEE"], "Annuler la dette");
  const proposeur = d.evenements[0]!.auteurId;
  if (d.etat === "PROPOSEE" && auteurId !== proposeur) {
    throw new TransitionInvalideError("Seul l'auteur de la proposition peut la retirer avant confirmation");
  }
  // Depuis CONTESTEE : simplification V1 — l'une ou l'autre partie peut acter
  // l'abandon (livrable 6 §4). Une vraie double confirmation d'abandon est
  // une amélioration possible, non bloquante pour la V1.
  ajouterEvenement(db, { detteId, type: "DETTE_ANNULEE", auteurId, payload: {} });
}

/**
 * Annulation par le support (admin) — contourne volontairement la garde
 * "seul l'auteur de la proposition" : c'est tout le point, débloquer une
 * requête que ni l'un ni l'autre ne fait avancer. payload.parAdmin distingue
 * cette annulation d'un retrait volontaire pour l'affichage (livrable admin).
 */
export function annulerParAdmin(db: Database.Database, detteId: DetteId, adminId: PersonneId) {
  const d = chargerDette(db, detteId);
  exigerEtat(d, ["PROPOSEE", "CONTESTEE"], "Annuler la dette (support)");
  ajouterEvenement(db, { detteId, type: "DETTE_ANNULEE", auteurId: adminId, payload: { parAdmin: true } });
}

// ---------------------------------------------------------------------------
// Commandes — contre-proposition
// ---------------------------------------------------------------------------

export function proposerContreProposition(
  db: Database.Database,
  detteId: DetteId,
  auteurId: PersonneId,
  nouveauMontant: Montant,
) {
  const d = chargerDette(db, detteId);
  exigerEtat(d, ["CONTESTEE", "ACTIVE", "LITIGE"], "Faire une contre-proposition");
  ajouterEvenement(db, {
    detteId,
    type: "CONTRE_PROPOSITION",
    auteurId,
    payload: { montant: nouveauMontant },
  });
}

export function accepterContreProposition(
  db: Database.Database,
  detteId: DetteId,
  auteurId: PersonneId,
) {
  const d = chargerDette(db, detteId);
  exigerEtat(d, ["CONTESTEE", "ACTIVE", "LITIGE"], "Accepter la contre-proposition");
  const dernierEvt = d.evenements[d.evenements.length - 1];
  if (dernierEvt?.type !== "CONTRE_PROPOSITION") {
    throw new TransitionInvalideError("Aucune contre-proposition en attente");
  }
  if (dernierEvt.auteurId === auteurId) {
    throw new TransitionInvalideError("L'auteur de la contre-proposition ne peut pas l'accepter lui-même");
  }
  ajouterEvenement(db, { detteId, type: "CONTRE_PROPOSITION_ACCEPTEE", auteurId, payload: {} });
}

export function refuserContreProposition(
  db: Database.Database,
  detteId: DetteId,
  auteurId: PersonneId,
  motif: string,
) {
  const d = chargerDette(db, detteId);
  const dernierEvt = d.evenements[d.evenements.length - 1];
  if (dernierEvt?.type !== "CONTRE_PROPOSITION") {
    throw new TransitionInvalideError("Aucune contre-proposition en attente");
  }
  ajouterEvenement(db, { detteId, type: "CONTRE_PROPOSITION_REFUSEE", auteurId, payload: { motif } });
  ajouterEvenement(db, {
    detteId,
    type: "LITIGE_OUVERT",
    auteurId,
    payload: { raison: "contre-proposition refusée sans nouvel accord" },
  });
}

// ---------------------------------------------------------------------------
// Commandes — remboursements (livrable 6 §1)
// ---------------------------------------------------------------------------

export function declarerRemboursement(
  db: Database.Database,
  detteId: DetteId,
  auteurId: PersonneId,
  montantRembourse: Montant,
  moyen: string,
  referenceMobileMoney?: string,
): string {
  const d = chargerDette(db, detteId);
  exigerEtat(d, ["ACTIVE"], "Déclarer un remboursement");
  if (auteurId !== d.preteurId && auteurId !== d.emprunteurId) {
    throw new TransitionInvalideError("Seules les deux parties de la dette peuvent déclarer un remboursement");
  }
  if ((montantRembourse as number) > (d.soldeRestant as number)) {
    throw new TransitionInvalideError(
      `Le montant déclaré (${montantRembourse} FCFA) dépasse le solde restant (${d.soldeRestant} FCFA)`,
    );
  }
  const evt = ajouterEvenement(db, {
    detteId,
    type: "REMBOURSEMENT_DECLARE",
    auteurId,
    payload: {
      montant: montantRembourse,
      moyen,
      referenceMobileMoney: referenceMobileMoney ?? null, // facultative, non vérifiée (livrable 6 §2)
    },
  });
  return evt.id;
}

export function annulerRemboursement(
  db: Database.Database,
  detteId: DetteId,
  auteurId: PersonneId,
  evenementCibleId: string,
) {
  const d = chargerDette(db, detteId);
  const cible = d.evenements.find((e) => e.id === evenementCibleId);
  if (!cible || cible.type !== "REMBOURSEMENT_DECLARE" || cible.auteurId !== auteurId) {
    throw new TransitionInvalideError("Déclaration de remboursement introuvable ou non modifiable par cet auteur");
  }
  const dejaTraite = d.evenements.some(
    (e) =>
      (e.type === "REMBOURSEMENT_CONFIRME" || e.type === "REMBOURSEMENT_CONTESTE") &&
      e.payload.evenementCibleId === evenementCibleId,
  );
  if (dejaTraite) {
    throw new TransitionInvalideError("Ce remboursement a déjà reçu une réponse, il ne peut plus être retiré");
  }
  ajouterEvenement(db, {
    detteId,
    type: "REMBOURSEMENT_ANNULE",
    auteurId,
    payload: { evenementCibleId },
  });
}

export function confirmerRemboursement(
  db: Database.Database,
  detteId: DetteId,
  auteurId: PersonneId,
  evenementCibleId: string,
) {
  const d = chargerDette(db, detteId);
  exigerEtat(d, ["ACTIVE"], "Confirmer un remboursement");
  if (auteurId !== d.preteurId && auteurId !== d.emprunteurId) {
    throw new TransitionInvalideError("Seules les deux parties de la dette peuvent confirmer un remboursement");
  }
  const declaration = d.evenements.find((e) => e.id === evenementCibleId && e.type === "REMBOURSEMENT_DECLARE");
  if (!declaration) {
    throw new TransitionInvalideError("Déclaration de remboursement introuvable");
  }
  if (declaration.auteurId === auteurId) {
    throw new TransitionInvalideError("L'auteur d'une déclaration ne peut pas la confirmer lui-même");
  }
  // Re-vérifié ici (pas seulement à la déclaration) : le solde a pu bouger entre-temps
  // (un autre remboursement confirmé). Sans ce garde-fou, l'événement serait ajouté
  // puis soldeDette() lèverait au prochain chargement — mais le journal est append-only,
  // impossible de revenir en arrière (livrable 3 §2-3).
  if ((declaration.payload.montant as number) > (d.soldeRestant as number)) {
    throw new TransitionInvalideError(
      `Ce remboursement (${declaration.payload.montant} FCFA) dépasse le solde restant (${d.soldeRestant} FCFA) — probablement un autre remboursement confirmé entre-temps`,
    );
  }
  ajouterEvenement(db, {
    detteId,
    type: "REMBOURSEMENT_CONFIRME",
    auteurId,
    payload: { evenementCibleId },
  });
  const apres = chargerDette(db, detteId);
  if ((apres.soldeRestant as number) === 0) {
    ajouterEvenement(db, { detteId, type: "DETTE_SOLDEE", auteurId, payload: {} });
  }
}

export function contesterRemboursement(
  db: Database.Database,
  detteId: DetteId,
  auteurId: PersonneId,
  evenementCibleId: string,
  motif: string,
) {
  const d = chargerDette(db, detteId);
  exigerEtat(d, ["ACTIVE"], "Contester un remboursement");
  if (auteurId !== d.preteurId && auteurId !== d.emprunteurId) {
    throw new TransitionInvalideError("Seules les deux parties de la dette peuvent contester un remboursement");
  }
  const declaration = d.evenements.find((e) => e.id === evenementCibleId && e.type === "REMBOURSEMENT_DECLARE");
  if (!declaration) {
    throw new TransitionInvalideError("Déclaration de remboursement introuvable");
  }
  if (declaration.auteurId === auteurId) {
    throw new TransitionInvalideError("L'auteur d'une déclaration ne peut pas la contester lui-même");
  }
  ajouterEvenement(db, {
    detteId,
    type: "REMBOURSEMENT_CONTESTE",
    auteurId,
    payload: { evenementCibleId, motif },
  });
  ajouterEvenement(db, {
    detteId,
    type: "LITIGE_OUVERT",
    auteurId,
    payload: { raison: "remboursement contesté" },
  });
}

// ---------------------------------------------------------------------------
// Commandes — pardon et litige (livrable 6 §3-4)
// ---------------------------------------------------------------------------

export function pardonnerDette(db: Database.Database, detteId: DetteId, auteurId: PersonneId) {
  const d = chargerDette(db, detteId);
  exigerEtat(d, ["ACTIVE", "LITIGE"], "Pardonner la dette");
  if (auteurId !== d.preteurId) {
    throw new TransitionInvalideError("Seul le créancier peut pardonner ce qui lui est dû");
  }
  ajouterEvenement(db, { detteId, type: "DETTE_PARDONNEE", auteurId, payload: {} });
}

export function resoudreLitige(
  db: Database.Database,
  detteId: DetteId,
  auteurId: PersonneId,
  nouveauMontant?: Montant,
) {
  const d = chargerDette(db, detteId);
  exigerEtat(d, ["LITIGE"], "Résoudre le litige");
  ajouterEvenement(db, {
    detteId,
    type: "LITIGE_RESOLU",
    auteurId,
    payload: nouveauMontant !== undefined ? { nouveauMontant } : {},
  });
}

export function contesterDetteSoldee(
  db: Database.Database,
  detteId: DetteId,
  auteurId: PersonneId,
  motif: string,
) {
  const d = chargerDette(db, detteId);
  exigerEtat(d, ["SOLDEE"], "Contester une dette soldée");
  ajouterEvenement(db, {
    detteId,
    type: "LITIGE_OUVERT",
    auteurId,
    payload: { raison: "contestation tardive", motif },
  });
}
