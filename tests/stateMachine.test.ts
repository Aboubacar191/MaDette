import { beforeEach, describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import {
  accepterContreProposition,
  annulerDette,
  annulerParAdmin,
  chargerDette,
  confirmerDette,
  confirmerRemboursement,
  contesterDette,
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
} from "../src/domain/stateMachine.js";
import { montant } from "../src/domain/types.js";
import { ajouterEvenement, listerTousLesEvenements, verifierIntegriteChaine } from "../src/domain/events.js";
import { deriveDette } from "../src/domain/stateMachine.js";

let db: Database.Database;
const AWA = "awa";
const FATOU = "fatou";

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(readFileSync(new URL("../src/db/schema.sql", import.meta.url), "utf8"));
});

describe("scénario doré 1 — proposer puis confirmer", () => {
  it("passe de PROPOSEE à ACTIVE quand l'autre partie confirme", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(15_000),
      description: "avance taxi",
    });
    expect(chargerDette(db, detteId).etat).toBe("PROPOSEE");

    confirmerDette(db, detteId, FATOU);
    expect(chargerDette(db, detteId).etat).toBe("ACTIVE");
  });

  it("l'auteur de la proposition ne peut pas se confirmer lui-même", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(15_000),
      description: "",
    });
    expect(() => confirmerDette(db, detteId, AWA)).toThrow(TransitionInvalideError);
  });
});

describe("annulation par le support (admin)", () => {
  const SUPPORT = "admin";

  it("annule une requête PROPOSEE même si l'admin n'est l'auteur ni d'une partie ni de l'autre", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(15_000),
      description: "",
    });
    annulerParAdmin(db, detteId, SUPPORT);
    const d = chargerDette(db, detteId);
    expect(d.etat).toBe("ANNULEE");
    // L'événement est tracé comme venant du support, pas de l'une des deux parties.
    expect(d.evenements[d.evenements.length - 1]!.auteurId).toBe(SUPPORT);
    expect(d.evenements[d.evenements.length - 1]!.payload.parAdmin).toBe(true);
  });

  it("annule aussi une requête CONTESTEE", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(15_000),
      description: "",
    });
    contesterDette(db, detteId, FATOU, "pas d'accord sur le montant");
    annulerParAdmin(db, detteId, SUPPORT);
    expect(chargerDette(db, detteId).etat).toBe("ANNULEE");
  });

  it("refuse d'annuler une dette déjà ACTIVE — ce n'est plus une requête en attente", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(15_000),
      description: "",
    });
    confirmerDette(db, detteId, FATOU);
    expect(() => annulerParAdmin(db, detteId, SUPPORT)).toThrow(TransitionInvalideError);
  });
});

describe("scénario doré 2 — contester puis contre-proposition acceptée", () => {
  it("CONTESTEE -> ACTIVE via une contre-proposition acceptée", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(15_000),
      description: "",
    });
    contesterDette(db, detteId, FATOU, "ce n'était pas 15000 mais 10000");
    expect(chargerDette(db, detteId).etat).toBe("CONTESTEE");

    proposerContreProposition(db, detteId, FATOU, montant(10_000));
    accepterContreProposition(db, detteId, AWA);

    const d = chargerDette(db, detteId);
    expect(d.etat).toBe("ACTIVE");
    expect(d.soldeRestant as number).toBe(10_000);
  });
});

describe("contester et proposer en une seule action (fusion)", () => {
  it("contesterEtProposer déclenche la contestation puis la contre-proposition d'un coup", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(15_000),
      description: "",
    });

    contesterEtProposer(db, detteId, FATOU, "ce n'était pas 15000", montant(10_000));

    const d = chargerDette(db, detteId);
    expect(d.etat).toBe("CONTESTEE");
    expect(d.evenements.map((e) => e.type)).toEqual([
      "DETTE_PROPOSEE",
      "DETTE_CONTESTEE",
      "CONTRE_PROPOSITION",
    ]);

    accepterContreProposition(db, detteId, AWA);
    expect(chargerDette(db, detteId).soldeRestant as number).toBe(10_000);
  });

  it("sans montant, ne fait que contester (le motif seul reste possible)", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(15_000),
      description: "",
    });

    contesterEtProposer(db, detteId, FATOU, "pas d'accord, mais je ne sais pas encore combien");

    const d = chargerDette(db, detteId);
    expect(d.etat).toBe("CONTESTEE");
    expect(d.evenements.map((e) => e.type)).toEqual(["DETTE_PROPOSEE", "DETTE_CONTESTEE"]);
  });
});

describe("scénario doré 3 — remboursement partiel confirmé", () => {
  it("le solde est recalculé et identique pour les deux parties", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(15_000),
      description: "",
    });
    confirmerDette(db, detteId, FATOU);

    const idEvt = declarerRemboursement(db, detteId, FATOU, montant(5_000), "espèces");
    // Avant confirmation, le solde ne doit pas bouger (livrable 6, invariant 1).
    expect(chargerDette(db, detteId).soldeRestant as number).toBe(15_000);

    confirmerRemboursement(db, detteId, AWA, idEvt);
    const d = chargerDette(db, detteId);
    expect(d.soldeRestant as number).toBe(10_000);
    expect(d.etat).toBe("ACTIVE");
  });

  it("solde = 0 et confirmé -> passage automatique à SOLDEE", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(5_000),
      description: "",
    });
    confirmerDette(db, detteId, FATOU);
    const idEvt = declarerRemboursement(db, detteId, FATOU, montant(5_000), "espèces");
    confirmerRemboursement(db, detteId, AWA, idEvt);
    expect(chargerDette(db, detteId).etat).toBe("SOLDEE");
  });
});

describe("remboursement — montant supérieur au solde restant refusé", () => {
  it("refuse de déclarer un remboursement supérieur au solde restant", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(10_000),
      description: "",
    });
    confirmerDette(db, detteId, FATOU);

    expect(() => declarerRemboursement(db, detteId, FATOU, montant(10_001), "espèces")).toThrow(TransitionInvalideError);
    // Rien n'a été ajouté au journal : la dette se recharge normalement, solde inchangé.
    expect(chargerDette(db, detteId).soldeRestant as number).toBe(10_000);
  });

  it("refuse de confirmer un remboursement devenu supérieur au solde restant entre-temps, sans corrompre le journal", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(10_000),
      description: "",
    });
    confirmerDette(db, detteId, FATOU);

    const premiereDeclaration = declarerRemboursement(db, detteId, FATOU, montant(6_000), "espèces");
    const secondeDeclaration = declarerRemboursement(db, detteId, FATOU, montant(6_000), "espèces");
    confirmerRemboursement(db, detteId, AWA, premiereDeclaration);
    // Solde restant = 4 000 ; la seconde déclaration (6 000) le dépasse désormais.
    expect(() => confirmerRemboursement(db, detteId, AWA, secondeDeclaration)).toThrow(TransitionInvalideError);

    // Le journal reste chargeable et cohérent — la tentative rejetée n'a rien ajouté.
    const d = chargerDette(db, detteId);
    expect(d.soldeRestant as number).toBe(4_000);
    expect(d.etat).toBe("ACTIVE");
  });
});

describe("résilience — une dette déjà corrompue en base (avant ce garde-fou) ne doit plus jamais planter", () => {
  it("bascule en LITIGE avec solde à zéro au lieu de lever une exception, et reste réparable", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(10_000),
      description: "",
    });
    confirmerDette(db, detteId, FATOU);

    // Simule un journal déjà corrompu (écrit avant l'ajout du garde-fou dans
    // confirmerRemboursement) : deux remboursements de 6 000 confirmés sur une
    // dette de 10 000, en contournant volontairement la machine à états.
    const declare1 = ajouterEvenement(db, {
      detteId,
      type: "REMBOURSEMENT_DECLARE",
      auteurId: FATOU,
      payload: { montant: 6_000, moyen: "espèces", referenceMobileMoney: null },
    });
    ajouterEvenement(db, { detteId, type: "REMBOURSEMENT_CONFIRME", auteurId: AWA, payload: { evenementCibleId: declare1.id } });
    const declare2 = ajouterEvenement(db, {
      detteId,
      type: "REMBOURSEMENT_DECLARE",
      auteurId: FATOU,
      payload: { montant: 6_000, moyen: "espèces", referenceMobileMoney: null },
    });
    ajouterEvenement(db, { detteId, type: "REMBOURSEMENT_CONFIRME", auteurId: AWA, payload: { evenementCibleId: declare2.id } });

    // Avant ce correctif, chargerDette aurait levé une exception ici (solde -2 000)
    // et planté toute page qui la touche (tableau de bord des deux parties inclus).
    const d = chargerDette(db, detteId);
    expect(d.etat).toBe("LITIGE");
    expect(d.incoherenceCalcul).toBe(true);
    expect(d.soldeRestant as number).toBe(0);

    // Le support corrige en fixant le vrai montant total (12 000 = 6 000 + 6 000 déjà rendus).
    resoudreLitige(db, detteId, "admin", montant(12_000));
    const reparee = chargerDette(db, detteId);
    expect(reparee.etat).toBe("ACTIVE");
    expect(reparee.incoherenceCalcul).toBe(false);
    expect(reparee.soldeRestant as number).toBe(0);
  });
});

describe("remboursement — n'importe quelle partie peut déclarer, jamais se confirmer soi-même", () => {
  it("le créancier peut déclarer avoir reçu un paiement, l'emprunteur confirme", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(10_000),
      description: "",
    });
    confirmerDette(db, detteId, FATOU);

    const idEvt = declarerRemboursement(db, detteId, AWA, montant(4_000), "espèces");
    expect(() => confirmerRemboursement(db, detteId, AWA, idEvt)).toThrow(TransitionInvalideError);

    confirmerRemboursement(db, detteId, FATOU, idEvt);
    expect(chargerDette(db, detteId).soldeRestant as number).toBe(6_000);
  });
});

describe("scénario doré 4 — remboursement contesté ouvre un litige", () => {
  it("bascule en LITIGE si le créancier conteste avoir reçu le remboursement", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(15_000),
      description: "",
    });
    confirmerDette(db, detteId, FATOU);
    const idEvt = declarerRemboursement(db, detteId, FATOU, montant(5_000), "espèces");
    contesterRemboursement(db, detteId, AWA, idEvt, "je n'ai rien reçu");

    const d = chargerDette(db, detteId);
    expect(d.etat).toBe("LITIGE");
    // Le remboursement contesté ne doit pas avoir réduit le solde.
    expect(d.soldeRestant as number).toBe(15_000);

    resoudreLitige(db, detteId, FATOU);
    expect(chargerDette(db, detteId).etat).toBe("ACTIVE");
  });
});

describe("désaccord sur le montant — contestation, contre-proposition refusée, puis résolue depuis LITIGE", () => {
  it("une nouvelle contre-proposition reste possible depuis l'état LITIGE", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(15_000),
      description: "",
    });
    contesterDette(db, detteId, FATOU, "on avait dit 10000, pas 15000");
    expect(chargerDette(db, detteId).etat).toBe("CONTESTEE");

    proposerContreProposition(db, detteId, FATOU, montant(10_000));
    refuserContreProposition(db, detteId, AWA, "non, 15000 c'est le bon montant");
    expect(chargerDette(db, detteId).etat).toBe("LITIGE");

    // Avant le correctif, ceci levait TransitionInvalideError ("requis : CONTESTEE, ACTIVE").
    proposerContreProposition(db, detteId, AWA, montant(12_000));
    accepterContreProposition(db, detteId, FATOU);

    const d = chargerDette(db, detteId);
    expect(d.etat).toBe("ACTIVE");
    expect(d.soldeRestant as number).toBe(12_000);
  });
});

describe("scénario doré 5 — pardon de dette, garde créancier seul", () => {
  it("seul le créancier peut pardonner", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(15_000),
      description: "",
    });
    confirmerDette(db, detteId, FATOU);

    expect(() => pardonnerDette(db, detteId, FATOU)).toThrow(TransitionInvalideError);

    pardonnerDette(db, detteId, AWA);
    const d = chargerDette(db, detteId);
    expect(d.etat).toBe("SOLDEE");
    expect(d.soldeRestant as number).toBe(0);
  });
});

describe("invariant — contestation tardive d'une dette soldée", () => {
  it("rouvre un LITIGE sans effacer l'historique précédent", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(5_000),
      description: "",
    });
    confirmerDette(db, detteId, FATOU);
    const idEvt = declarerRemboursement(db, detteId, FATOU, montant(5_000), "espèces");
    confirmerRemboursement(db, detteId, AWA, idEvt);
    expect(chargerDette(db, detteId).etat).toBe("SOLDEE");

    const nbEvenementsAvant = chargerDette(db, detteId).evenements.length;
    contesterDetteSoldee(db, detteId, AWA, "tu ne m'as pas tout remboursé");

    const d = chargerDette(db, detteId);
    expect(d.etat).toBe("LITIGE");
    expect(d.evenements.length).toBe(nbEvenementsAvant + 1);
    // Tous les événements précédents sont encore là, inchangés.
    expect(d.evenements.slice(0, nbEvenementsAvant).every((e, i) => e.seq === i + 1)).toBe(true);
  });
});

describe("invariant 5 — rejeu du journal (déterminisme de deriveDette)", () => {
  it("rejouer deux fois le même journal produit le même résultat", () => {
    const detteId = proposerDette(db, {
      auteurId: AWA,
      preteurId: AWA,
      emprunteurId: FATOU,
      montant: montant(15_000),
      description: "",
    });
    confirmerDette(db, detteId, FATOU);
    const idEvt = declarerRemboursement(db, detteId, FATOU, montant(5_000), "espèces");
    confirmerRemboursement(db, detteId, AWA, idEvt);

    const evenements = listerTousLesEvenements(db).filter((e) => e.detteId === detteId);
    const rejeu1 = deriveDette(detteId, evenements);
    const rejeu2 = deriveDette(detteId, evenements);
    expect(rejeu1).toEqual(rejeu2);

    expect(verifierIntegriteChaine(db).intacte).toBe(true);
  });
});
