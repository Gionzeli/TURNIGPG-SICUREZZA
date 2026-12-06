import test from "node:test";
import assert from "node:assert/strict";
import { findPayrollLineCandidates } from "../src/payroll-line-candidates.js";

test("uses only the amount on the same line as the payroll label", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 2,
    text: "Paga base 1.468,88\nImponibile previdenziale 2.234,00"
  }]);
  assert.equal(rows.length, 2);
  assert.equal(rows.find(row => row.fieldKey === "base_pay").candidateValue, "1.468,88");
  assert.equal(rows.find(row => row.fieldKey === "taxable_social_security").candidateValue, "2.234,00");
});

test("does not interpret the word minimale alone as base salary", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 1,
    text: "MINIMALE 1.468,88"
  }]);
  assert.equal(rows.length, 0);
});

test("keeps multiple same-line amounts ambiguous", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 2,
    text: "Netto da pagare 1.200,00 1.350,00"
  }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].candidateValue, null);
  assert.deepEqual(rows[0].alternatives, ["1.200,00", "1.350,00"]);
});

test("preserves source precision when an amount has more than two decimals", () => {
  const rows = findPayrollLineCandidates([{
    pageNumber: 2,
    text: "Paga base 1.468,88000"
  }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].candidateValue, "1.468,88000");
  assert.deepEqual(rows[0].alternatives, ["1.468,88000"]);
});
