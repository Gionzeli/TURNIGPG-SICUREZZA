import test from "node:test";
import assert from "node:assert/strict";
import { buildPayrollLedger } from "../../src/payroll/payroll-ledger.js";

const row = (overrides = {}) => ({
  code: "X1",
  label: "Voce di prova",
  accountingCategory: "competence",
  payrollRole: "ordinary-pay",
  amount: 100,
  amountKind: "competence",
  amountParseStatus: "parsed",
  quantity: 10,
  quantityUnit: "hours",
  base: 10,
  rate: 1,
  ...overrides
});

test("separates competences, employee withholdings and employer contributions", () => {
  const ledger = buildPayrollLedger([
    row({ amount: 1500 }),
    row({ code: "T1", label: "Cessione", accountingCategory: "withholding", payrollRole: "salary-assignment", amount: -64, amountKind: "withholding" }),
    row({ code: "A1", label: "Fondo azienda", accountingCategory: "employer-contribution", payrollRole: "employer-health-fund", amount: 25, amountKind: "benefit" })
  ]);
  assert.equal(ledger.totals.competence.amount, 1500);
  assert.equal(ledger.totals.withholding.amount, -64);
  assert.equal(ledger.totals["employer-contribution"].amount, 25);
  assert.equal(ledger.totalsByRole["ordinary-pay"].amount, 1500);
  assert.equal(ledger.totalsByRole["salary-assignment"].amount, -64);
  assert.equal(ledger.totalsByRole["employer-health-fund"].amount, 25);
  assert.equal(ledger.netPay, null);
});

test("keeps tax bases, taxes and tax deductions in separate buckets", () => {
  const ledger = buildPayrollLedger([
    row({ accountingCategory: "tax-base", amount: 1800, amountKind: "tax_base" }),
    row({ accountingCategory: "tax", amount: 300, amountKind: "competence" }),
    row({ accountingCategory: "tax-deduction", amount: -100, amountKind: "withholding" })
  ]);
  assert.equal(ledger.totals["tax-base"].amount, 1800);
  assert.equal(ledger.totals.tax.amount, 300);
  assert.equal(ledger.totals["tax-deduction"].amount, -100);
  assert.equal(ledger.totals.competence.amount, null);
});

test("does not add an identical duplicate line twice", () => {
  const ledger = buildPayrollLedger([row(), row()]);
  assert.equal(ledger.totals.competence.amount, null);
  assert.equal(ledger.totals.competence.excludedRows, 2);
  assert.equal(ledger.duplicateGroups.length, 1);
  assert.equal(ledger.counts.duplicateCandidates, 2);
});

test("unparsed and unavailable amounts stay null and are not totaled", () => {
  const ledger = buildPayrollLedger([
    row({ amount: null, amountParseStatus: "unparsed" }),
    row({ code: "X2", amount: null, amountParseStatus: "not-available" })
  ]);
  assert.equal(ledger.totals.competence.amount, null);
  assert.equal(ledger.counts.unparsedAmounts, 1);
  assert.equal(ledger.counts.unavailableAmounts, 1);
  assert.equal(ledger.rows[0].amount, null);
});

test("rounds aggregate values to cents without merging quantity, base or rate", () => {
  const ledger = buildPayrollLedger([
    row({ amount: 10.105, quantity: 2, base: 5.0525, rate: 30 }),
    row({ code: "X2", amount: 0.1 })
  ]);
  assert.equal(ledger.totals.competence.amount, 10.21);
  assert.equal(ledger.rows[0].quantity, 2);
  assert.equal(ledger.rows[0].base, 5.0525);
  assert.equal(ledger.rows[0].rate, 30);
});

test("normalizes whitespace when detecting exact duplicate candidates", () => {
  const ledger = buildPayrollLedger([
    row({ label: "Retribuzione   ordinaria" }),
    row({ label: " RETRIBUZIONE ordinaria " })
  ]);
  assert.equal(ledger.duplicateGroups.length, 1);
  assert.equal(ledger.counts.duplicateCandidates, 2);
  assert.equal(ledger.totals.competence.amount, null);
});
