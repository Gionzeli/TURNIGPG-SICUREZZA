import test from "node:test";
import assert from "node:assert/strict";
import { adaptParsedPayroll } from "../src/core/payroll/payroll-ledger-adapter.mjs";

test("adapts parser's official totals and keeps benefits/tax bases non-additive", () => {
  const result = adaptParsedPayroll({
    profile: { cnel: "HV17", level: "4" },
    values: { paga_base: 1200, scatti: 40 },
    payroll_items: [
      { code: "A1", label: "Retribuzione", competence: 900, evidence: "synthetic" },
      { code: "B1", label: "IVS", withholding: 82, tax_base: 900 },
      { code: "C1", label: "Buoni pasto", benefit: 42 },
      { label: "TOTALE COMPETENZE", competence: 1000 },
      { label: "TOTALE TRATTENUTE", withholding: 200 },
      { label: "NETTO DEL MESE", competence: 800 },
      { label: "Arrotondamento", adjustment: 0 }
    ]
  });
  assert.equal(result.reconciliation.arithmetic.status, "balanced");
  assert.equal(result.reconciliation.detail.status, "not_checked");
  assert.equal(result.reconciliation.nonAdditiveFields.benefits[0].amount, 42);
  assert.equal(result.reconciliation.nonAdditiveFields.taxBases[0].amount, 900);
  assert.equal(result.automaticCorrection, false);
  assert.equal(result.persistencePerformed, false);
});

test("does not invent totals when parser omitted official summary", () => {
  const result = adaptParsedPayroll({
    payroll_items: [
      { label: "Retribuzione", competence: 950 },
      { label: "INPS", withholding: 80 }
    ]
  });
  assert.equal(result.reconciliation.arithmetic.status, "incomplete");
  assert.ok(result.warnings.some(w => /Riepilogo ufficiale incompleto/.test(w)));
});

test("keeps all parser rows and never silently deduplicates possible repeats", () => {
  const result = adaptParsedPayroll({
    payroll_items: [
      { code: "OT", label: "Straordinario", competence: 120 },
      { code: "OT", label: "Straordinario", competence: 120 }
    ]
  });
  assert.equal(result.lines.length, 2);
  assert.equal(result.reconciliation.possibleDuplicates.length, 1);
});

test("recognizes the actual Securpol/G4 parser summary labels", () => {
  const result = adaptParsedPayroll({
    payroll_items: [
      { label: "TOTALE LORDO", competence: 2234.43 },
      { label: "TOTALE TRATTENUTE", withholding: 592 },
      { label: "NETTO BUSTA", competence: 1643 },
      { label: "Arrotondamento", adjustment: 0.57 }
    ]
  });
  assert.equal(result.summary.grossCompetence, 2234.43);
  assert.equal(result.summary.totalWithholding, 592);
  assert.equal(result.summary.netPay, 1643);
  assert.equal(result.summary.rounding, 0.57);
  assert.deepEqual(result.lines.map(line => line.label), ["Arrotondamento"]);
  assert.equal(result.reconciliation.arithmetic.status, "balanced");
});
