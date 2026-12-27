import test from "node:test";
import assert from "node:assert/strict";
import { extractPayrollMealVoucherUnit } from "../src/core/services/payroll-meal-voucher-unit.mjs";

test("riconosce 5,29 euro per buono dal cedolino Securpol quando il totale quadrato", () => {
  const result = extractPayrollMealVoucherUnit([{ label: "Buoni pasto CIT BARI BAT", base: "5,29000", quantity: "13,00000", benefit: 68.77 }]);
  assert.equal(result.value, 5.29);
  assert.match(result.evidence, /5,29.*13.*68,77/);
});

test("riconosce 2 euro per buono dal layout G4 quando il totale quadrato", () => {
  const result = extractPayrollMealVoucherUnit([{ label: "Buoni pasto", quantity: "13,00000", base: "2,00000", benefit: 26 }]);
  assert.equal(result.value, 2);
  assert.match(result.evidence, /2,00.*13.*26,00/);
});

test("non scambia il totale mensile per il valore unitario quando i numeri non quadrano", () => {
  const result = extractPayrollMealVoucherUnit([{ label: "Buoni pasto", base: "5,29000", quantity: "13,00000", benefit: 26 }]);
  assert.equal(result.value, null);
  assert.match(result.reason, /non sono tutti leggibili o coerenti/);
});

test("non sceglie arbitrariamente se un cedolino contiene tariffe diverse", () => {
  const result = extractPayrollMealVoucherUnit([
    { label: "Buoni pasto A", base: "2,00", quantity: "10,00", benefit: 20 },
    { label: "Buoni pasto B", base: "5,29", quantity: "10,00", benefit: 52.90 }
  ]);
  assert.equal(result.value, null);
  assert.match(result.reason, /valori unitari diversi/);
});
