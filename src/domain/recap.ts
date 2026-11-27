// Document récapitulatif V1 (livrable 5) : contenu + double hash de vérification.
// Pas de PDF/A, pas d'horodatage qualifié tiers, pas de signature légale (reportés V2).

import { jsonCanonique, sha256 } from "./events.js";
import type { DetteView } from "./types.js";

export interface Recapitulatif {
  detteId: string;
  genereLe: string;
  parties: { preteur: string; emprunteur: string };
  capitalInitial: number;
  soldeRestant: number;
  etat: string;
  evenements: { type: string; auteur: string; horodatage: string }[];
  hashExport: string;
  hashJournal: string;
  mentionDePortee: string;
}

const MENTION_DE_PORTEE =
  "Ce document reflète un accord confirmé mutuellement dans l'application à la date indiquée. " +
  "Il n'a pas de valeur de signature électronique légale.";

/**
 * hashExport ne porte QUE sur le contenu lié à l'état (parties + événements),
 * JAMAIS sur la date d'export — pour que deux exports du même état produisent
 * toujours le même hashExport (livrable 5, invariant 2).
 */
export function genererRecap(
  d: DetteView,
  nomsPersonnes: Record<string, string>,
): Recapitulatif {
  const dernier = d.evenements[d.evenements.length - 1];
  if (!dernier) throw new Error("Impossible de générer un récapitulatif sans événement");

  const contenuPourHash = {
    detteId: d.id,
    parties: {
      preteur: nomsPersonnes[d.preteurId] ?? d.preteurId,
      emprunteur: nomsPersonnes[d.emprunteurId] ?? d.emprunteurId,
    },
    evenements: d.evenements.map((e) => ({
      type: e.type,
      auteur: e.auteurId,
      horodatage: e.horodatage,
      payload: e.payload,
    })),
  };

  const hashExport = sha256(jsonCanonique(contenuPourHash));

  return {
    detteId: d.id,
    genereLe: new Date().toISOString(),
    parties: contenuPourHash.parties,
    capitalInitial: d.capitalInitial as number,
    soldeRestant: d.soldeRestant as number,
    etat: d.etat,
    evenements: d.evenements.map((e) => ({
      type: e.type,
      auteur: nomsPersonnes[e.auteurId] ?? e.auteurId,
      horodatage: e.horodatage,
    })),
    hashExport,
    hashJournal: dernier.hash,
    mentionDePortee: MENTION_DE_PORTEE,
  };
}
