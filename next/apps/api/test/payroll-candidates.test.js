import test from "node:test";
import assert from "node:assert/strict";
import { findPayrollCandidates } from "../src/payroll-candidates.js";

test("extracts a single nearby amount as an unconfirmed candidate with page evidence", () => {
  const result = findPayrollCandidates([{
    pageNumber: 2,
    source: "pdf-text",
    text: "Paga base 1.468,88 euro"
  }]);
  assert.equal(result.length, 1);
  assert.equal(result[0].fieldKey, "base_pay");
  assert.equal(result[0].candidateValue, "1.468,88");
  assert.equal(result[0].pageNumber, 2);
  assert.equal(result[0].ambiguous, false);
});

test("does not choose between multiple amounts", () => {
  const result = findPayrollCandidates([{
    pageNumber: 1,
    text: "Netto da pagare 1.200,00 1.350,00 euro"
  }]);
  assert.equal(result[0].candidateValue, null);
  assert.equal(result[0].ambiguous, true);
  assert.deepEqual(result[0].alternatives, ["1.200,00", "1.350,00"]);
});

test("returns no candidate when a label is absent", () => {
  assert.deepEqual(findPayrollCandidates([{ pageNumber: 1, text: "Documento di servizio" }]), []);
});

test("does not treat the word minimale alone as evidence of base pay", () => {
  const result = findPayrollCandidates([{
    pageNumber: 1,
    text: "MINIMALE 1.468,88000"
  }]);
  assert.deepEqual(result, []);
});

test("accepts explicit retribuzione base wording", () => {
  const result = findPayrollCandidates([{
    pageNumber: 2,
    text: "Retribuzione base 1.468,88 euro"
  }]);
  assert.equal(result.length, 1);
  assert.equal(result[0].fieldKey, "base_pay");
  assert.equal(result[0].candidateValue, "1.468,88");
});

test("preserves five decimal places instead of truncating the source amount", () => {
  const result = findPayrollCandidates([{
    pageNumber: 2,
    text: "Paga base 1.468,88000 euro"
  }]);
  assert.equal(result.length, 1);
  assert.equal(result[0].candidateValue, "1.468,88000");
});

test("recognizes municipal/regional tax, fifth assignment and explicitly paid hours separately", () => {
  const result = findPayrollCandidates([{ pageNumber: 3, text:
    "Addizionale regionale 67,49\\nAddizionale comunale 27,08\\nCessione del quinto 120,00\\nOre notturne retribuite 16,00"
  }]);
  assert.deepEqual(result.map(row => row.fieldKey).sort(), [
    "fifth_assignment", "municipal_additional_tax", "night_pay", "paid_night_hours", "regional_additional_tax"
  ]);
  assert.ok(result.every(row => row.pageNumber === 3));
});


test("extracts paid overtime hours from the quantity column, not the pay amount, in Zucchetti rows", () => {
  const result = findPayrollCandidates([{
    pageNumber: 2,
    text: "* Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75"
  }]);
  const overtimeHours = result.find(row => row.fieldKey === "paid_overtime_hours");
  assert.ok(overtimeHours);
  assert.equal(overtimeHours.candidateValue, "40,50000");
  assert.equal(overtimeHours.ambiguous, false);
});


test("extracts ordinary paid hours from the Zucchetti quantity column", () => {
  const result = findPayrollCandidates([{
    pageNumber: 2,
    text: "Ore ordinarie 94,25000 ORE 1.468,88"
  }]);
  const ordinaryHours = result.find(row => row.fieldKey === "paid_ordinary_hours");
  assert.ok(ordinaryHours);
  assert.equal(ordinaryHours.candidateValue, "94,25000");
  assert.equal(ordinaryHours.ambiguous, false);
});
