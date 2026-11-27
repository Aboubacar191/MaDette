// Moteur de calcul V1 (livrable 4) : arithmétique entière FCFA stricte,
// échéancier calculé et non saisi, et calcul indépendant de vérification.
// Pas de TEG ni de plafond d'usure en V1 (reportés V2, livrable 1 §2.E).

import { montant, type Montant } from "./types.js";

/** Erreur levée quand le moteur principal et le vérificateur divergent (livrable 4 §4). */
export class IncoherenceCalculError extends Error {
  constructor(contexte: string, principal: number, verification: number) {
    super(
      `Incohérence de calcul (${contexte}) : moteur=${principal} vérificateur=${verification}. ` +
        `Par règle d'arrêt (livrable 4 §4), aucun solde n'est affiché tant que ce n'est pas résolu.`,
    );
  }
}

// ---------------------------------------------------------------------------
// Échéancier — calculé, jamais saisi ligne par ligne (livrable 4 §1, invariant 1)
// ---------------------------------------------------------------------------

/**
 * Répartit `capital` en `nombreEcheances` montants entiers dont la somme est
 * EXACTEMENT égale au capital. Le reste de la division entière est distribué
 * à raison de +1 F sur les premières échéances.
 */
export function genererEcheancier(capital: Montant, nombreEcheances: number): Montant[] {
  if (nombreEcheances < 1 || !Number.isInteger(nombreEcheances)) {
    throw new Error("nombreEcheances doit être un entier >= 1");
  }
  const base = Math.floor(capital / nombreEcheances);
  const reste = capital - base * nombreEcheances;
  const echeances: Montant[] = [];
  for (let i = 0; i < nombreEcheances; i++) {
    echeances.push(montant(base + (i < reste ? 1 : 0)));
  }
  return echeances;
}

function sommeEcheancier(echeances: Montant[]): Montant {
  return montant(echeances.reduce((acc, m) => acc + m, 0));
}

/** Vérificateur indépendant de l'échéancier (livrable 4 §4) : simple re-somme. */
export function genererEcheancierVerifie(
  capital: Montant,
  nombreEcheances: number,
): Montant[] {
  const echeances = genererEcheancier(capital, nombreEcheances);
  const somme = sommeEcheancier(echeances);
  if (somme !== capital) {
    throw new IncoherenceCalculError("échéancier", capital, somme);
  }
  return echeances;
}

// ---------------------------------------------------------------------------
// Solde d'une dette — deux implémentations indépendantes (livrable 4 §4)
// ---------------------------------------------------------------------------

/** Moteur principal : boucle incrémentale (style "mise à jour au fil de l'eau"). */
export function calculerSoldePrincipal(
  capitalReference: Montant,
  remboursementsConfirmes: Montant[],
): number {
  let solde = capitalReference as number;
  for (const r of remboursementsConfirmes) {
    solde -= r;
  }
  return solde;
}

/** Vérificateur : repart de zéro par une voie de calcul structurellement différente. */
export function calculerSoldeVerification(
  capitalReference: Montant,
  remboursementsConfirmes: Montant[],
): number {
  const totalRembourse = remboursementsConfirmes
    .filter((m) => Number.isInteger(m))
    .reduce((acc, m) => acc + m, 0);
  return (capitalReference as number) - totalRembourse;
}

/**
 * Solde officiel d'une dette. Les deux calculs doivent impérativement
 * s'accorder (livrable 4, invariant 2) ; sinon on ne retourne rien (on lève).
 */
export function soldeDette(
  capitalReference: Montant,
  remboursementsConfirmes: Montant[],
): Montant {
  const principal = calculerSoldePrincipal(capitalReference, remboursementsConfirmes);
  const verification = calculerSoldeVerification(capitalReference, remboursementsConfirmes);
  if (principal !== verification) {
    throw new IncoherenceCalculError("soldeDette", principal, verification);
  }
  if (principal < 0) {
    throw new Error(
      `Solde négatif (${principal}) : un remboursement confirmé dépasse le capital restant — ` +
        `ne devrait jamais arriver si la machine à états a bien gardé la confirmation.`,
    );
  }
  return montant(principal);
}

// ---------------------------------------------------------------------------
// Solde net entre deux personnes (livrable 4 §2, livrable 3 invariant 6)
// ---------------------------------------------------------------------------

export interface DetteSignee {
  preteurId: string;
  emprunteurId: string;
  soldeRestant: Montant;
}

/**
 * Somme signée de toutes les dettes actives/soldées entre A et B, du point
 * de vue de A : positif si B doit net à A, négatif si A doit net à B.
 * Antisymétrique par construction : soldeNet(dettes, A, B) === -soldeNet(dettes, B, A).
 */
export function soldeNet(
  dettes: DetteSignee[],
  personneA: string,
  personneB: string,
): number {
  let net = 0;
  for (const d of dettes) {
    if (d.preteurId === personneA && d.emprunteurId === personneB) {
      net += d.soldeRestant;
    } else if (d.preteurId === personneB && d.emprunteurId === personneA) {
      net -= d.soldeRestant;
    }
  }
  return net;
}
