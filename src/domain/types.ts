// Types du domaine — V1 (livrables 1 à 8 de la spécification)
// Toute somme d'argent est un entier FCFA strict (livrable 4, principe 1).

/** Entier FCFA. Jamais de virgule flottante pour une somme d'argent. */
export type Montant = number & { readonly __brand: "MontantFCFA" };

export function montant(n: number): Montant {
  if (!Number.isInteger(n)) {
    throw new Error(`Montant non entier refusé : ${n}`);
  }
  return n as Montant;
}

export type PersonneId = string;
export type DetteId = string;
export type EventId = string;

/** Les 6 états du cycle de vie de la dette (livrable 3 §1). */
export type DetteEtat =
  | "PROPOSEE"
  | "CONTESTEE"
  | "ANNULEE"
  | "ACTIVE"
  | "LITIGE"
  | "SOLDEE";

/** Catalogue des événements (livrable 3 §2, étendu au livrable 6). */
export type EventType =
  | "DETTE_PROPOSEE"
  | "DETTE_CONFIRMEE"
  | "DETTE_CONTESTEE"
  | "DETTE_ANNULEE"
  | "CONTRE_PROPOSITION"
  | "CONTRE_PROPOSITION_ACCEPTEE"
  | "CONTRE_PROPOSITION_REFUSEE"
  | "REMBOURSEMENT_DECLARE"
  | "REMBOURSEMENT_ANNULE"
  | "REMBOURSEMENT_CONFIRME"
  | "REMBOURSEMENT_CONTESTE"
  | "LITIGE_OUVERT"
  | "LITIGE_RESOLU"
  | "DETTE_PARDONNEE"
  | "DETTE_SOLDEE";

/** Une ligne du journal d'événements, telle que stockée (append-only, livrable 3 §2 / §3). */
export interface EventRecord {
  seq: number;
  id: EventId;
  detteId: DetteId;
  type: EventType;
  auteurId: PersonneId;
  horodatage: string; // ISO 8601, horodatage serveur (pas qualifié tiers — livrable 3 §4, V2)
  payload: Record<string, unknown>;
  prevHash: string;
  hash: string;
}

/** Vue dérivée d'une dette, reconstruite en rejouant son journal (jamais stockée telle quelle). */
export interface DetteView {
  id: DetteId;
  preteurId: PersonneId;
  emprunteurId: PersonneId;
  capitalInitial: Montant;
  description: string;
  dateRetourPrevu: string | null;
  etat: DetteEtat;
  soldeRestant: Montant;
  remboursementsEnAttente: Montant;
  /** true si les deux calculs indépendants du solde se contredisent (ou solde négatif) —
   * voir livrable 4 §4 : on force alors LITIGE plutôt que d'afficher un solde faux. */
  incoherenceCalcul: boolean;
  evenements: EventRecord[];
}
