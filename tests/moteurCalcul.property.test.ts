import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  calculerSoldePrincipal,
  calculerSoldeVerification,
  genererEcheancier,
  soldeDette,
  soldeNet,
  type DetteSignee,
} from "../src/domain/moteurCalcul.js";
import { montant } from "../src/domain/types.js";

// Invariants du livrable 4 §3, vérifiés par propriétés.

describe("invariant 1 — conservation du capital dans l'échéancier", () => {
  it("la somme des échéances générées est toujours exactement le capital", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50_000_000 }),
        fc.integer({ min: 1, max: 24 }),
        (capital, n) => {
          const echeances = genererEcheancier(montant(capital), n);
          const somme = echeances.reduce((a, b) => a + b, 0);
          expect(somme).toBe(capital);
          expect(echeances).toHaveLength(n);
        },
      ),
    );
  });

  it("exemple concret : 10 000 F sur 3 échéances -> [3334, 3333, 3333]", () => {
    expect(genererEcheancier(montant(10_000), 3)).toEqual([3334, 3333, 3333]);
  });
});

describe("invariant 3 — typage entier préservé", () => {
  it("toutes les échéances générées sont des entiers", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10_000_000 }), fc.integer({ min: 1, max: 12 }), (capital, n) => {
        const echeances = genererEcheancier(montant(capital), n);
        for (const m of echeances) expect(Number.isInteger(m)).toBe(true);
      }),
    );
  });
});

describe("invariant 4 — commutativité des remboursements", () => {
  it("le solde final ne dépend pas de l'ordre des remboursements confirmés", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1000, max: 1_000_000 }),
        fc.array(fc.integer({ min: 1, max: 1000 }), { minLength: 0, maxLength: 8 }),
        (capitalBrut, remboursementsBrut) => {
          const capital = montant(capitalBrut);
          const totalRemb = remboursementsBrut.reduce((a, b) => a + b, 0);
          fc.pre(totalRemb <= capitalBrut); // on ne teste que des remboursements valides
          const remboursements = remboursementsBrut.map(montant);

          const soldeOrdreOriginal = soldeDette(capital, remboursements);
          const soldeOrdreInverse = soldeDette(capital, [...remboursements].reverse());
          expect(soldeOrdreOriginal).toBe(soldeOrdreInverse);
        },
      ),
    );
  });
});

describe("invariant 5 — déterminisme / idempotence", () => {
  it("calculer deux fois le même solde donne deux fois le même résultat", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), fc.array(fc.integer({ min: 0, max: 1000 })), (c, r) => {
        const capital = montant(c);
        const total = r.reduce((a, b) => a + b, 0);
        fc.pre(total <= c);
        const remboursements = r.map(montant);
        expect(soldeDette(capital, remboursements)).toBe(soldeDette(capital, remboursements));
      }),
    );
  });
});

describe("invariant 2 — exactitude du solde (double calcul)", () => {
  it("le moteur principal et le vérificateur tombent toujours sur la même valeur", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5_000_000 }), fc.array(fc.integer({ min: 1, max: 10_000 })), (c, r) => {
        const total = r.reduce((a, b) => a + b, 0);
        fc.pre(total <= c);
        const capital = montant(c);
        const remboursements = r.map(montant);
        expect(calculerSoldePrincipal(capital, remboursements)).toBe(
          calculerSoldeVerification(capital, remboursements),
        );
      }),
    );
  });
});

describe("invariant 6 — antisymétrie du solde net", () => {
  it("soldeNet(A,B) === -soldeNet(B,A)", () => {
    const dettes: DetteSignee[] = [
      { preteurId: "A", emprunteurId: "B", soldeRestant: montant(3000) },
      { preteurId: "B", emprunteurId: "A", soldeRestant: montant(1000) },
    ];
    const net = soldeNet(dettes, "A", "B");
    const inverse = soldeNet(dettes, "B", "A");
    expect(net).toBe(-inverse);
    expect(net).toBe(2000);
  });
});

describe("invariant 8 — neutralité de l'intérêt en V1", () => {
  it("le solde ne dépend que du capital et des remboursements, jamais d'un taux", () => {
    // En V1, aucune fonction du moteur n'accepte de taux d'intérêt : la neutralité
    // est garantie par construction (pas de paramètre à ignorer par erreur).
    const capital = montant(10_000);
    const remboursements = [montant(2_000)];
    expect(soldeDette(capital, remboursements)).toBe(8_000);
  });
});
