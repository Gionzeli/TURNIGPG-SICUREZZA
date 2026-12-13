import test from "node:test";
import assert from "node:assert/strict";
import { buildPayrollLedger, reviewPayrollLedgerAmounts, reviewPayrollLineArithmetic } from "../../src/payroll/payroll-ledger.js";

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


test("reviews monetary buckets separately and never derives gross or net pay", () => {
  const ledger = buildPayrollLedger([
    row({ amount: 1468.88, payrollRole: "ordinary-pay" }),
    row({ code: "S1", label: "Straordinario", amount: 50, payrollRole: "overtime", accountingCategory: "competence" }),
    row({ code: "I1", label: "IVS", amount: -120, payrollRole: "ivs", accountingCategory: "employee-social-contribution", amountKind: "withholding" }),
    row({ code: "R1", label: "IRPEF", amount: -80, payrollRole: "irpef", accountingCategory: "withholding", amountKind: "withholding" }),
    row({ code: "B1", label: "Imponibile IRPEF", amount: 1398.88, payrollRole: "taxable-base", accountingCategory: "tax-base" }),
    row({ code: "T1", label: "IRPEF lorda", amount: 210, payrollRole: "gross-tax", accountingCategory: "tax" }),
    row({ code: "D1", label: "Detrazioni", amount: -60, payrollRole: "tax-deduction", accountingCategory: "tax-deduction" }),
    row({ code: "U1", label: "Voce non classificata", accountingCategory: "unclassified", amount: 10 })
  ]);
  const review = reviewPayrollLedgerAmounts(ledger);
  assert.equal(review.readableCompetenceSubtotal, 1518.88);
  assert.equal(review.employeeWithholdingsSubtotal, -80);
  assert.equal(review.employeeSocialContributionsSubtotal, -120);
  assert.equal(review.taxesSubtotal, 210);
  assert.equal(review.taxDeductionsSubtotal, -60);
  assert.equal(review.taxableBases.rows.length, 1);
  assert.equal(review.unclassifiedRows.length, 1);
  assert.equal(review.grossPay, null);
  assert.equal(review.netPay, null);
  assert.equal(review.totalsAreNonAdditive, true);
});

test("excludes duplicate monetary rows from the reviewed subtotal", () => {
  const ledger = buildPayrollLedger([row({ amount: 100 }), row({ amount: 100 })]);
  const review = reviewPayrollLedgerAmounts(ledger);
  assert.equal(review.readableCompetenceSubtotal, null);
  assert.equal(review.duplicateGroups.length, 1);
  assert.equal(review.counts.duplicateCandidates, 2);
});


test("checks payroll arithmetic only from explicit mode, base, quantity and rate", () => {
  const result = reviewPayrollLineArithmetic([
    {
      code: "A1", label: "Straordinario 30%", amount: 65,
      amountParseStatus: "parsed",
      calculation: { mode: "premium-only", quantityUnit: "hours", base: 50, quantity: 4, ratePercent: 30 }
    },
    {
      code: "A2", label: "Voce senza formula", amount: 20,
      amountParseStatus: "parsed", calculation: null
    }
  ]);
  assert.equal(result.reviewed[0].expectedAmount, 60);
  assert.equal(result.reviewed[0].difference, 5);
  assert.equal(result.reviewed[0].status, "arithmetic-difference-review");
  assert.equal(result.discrepancies.length, 1);
  assert.equal(result.notComparable.length, 1);
});

test("supports explicitly identified full-rate calculations and blocks invalid formula inputs", () => {
  const result = reviewPayrollLineArithmetic([
    {
      code: "B1", label: "Lavoro con maggiorazione", amount: 130,
      amountParseStatus: "parsed",
      calculation: { mode: "full-rate", quantityUnit: "hours", base: 10, quantity: 10, ratePercent: 30 }
    },
    {
      code: "B2", label: "Formula non valida", amount: 100,
      amountParseStatus: "parsed",
      calculation: { mode: "mystery", quantityUnit: "hours", base: 10, quantity: 10, ratePercent: 0 }
    }
  ]);
  assert.equal(result.reviewed[0].expectedAmount, 130);
  assert.equal(result.reviewed[0].status, "arithmetic-match");
  assert.equal(result.notComparable.length, 1);
});


test("checks unit-rate payroll lines using printed quantity and five-decimal rate", () => {
  const result = reviewPayrollLineArithmetic([
    {
      code: "8016", label: "Straordinario domenicale/festivo", amount: 44.96,
      amountParseStatus: "parsed",
      calculation: { mode: "unit-rate", quantityUnit: "hours", base: 11.24072, quantity: 4, ratePercent: 0 }
    },
    {
      code: "8019", label: "Straordinario notturno", amount: 81,
      amountParseStatus: "parsed",
      calculation: { mode: "unit-rate", quantityUnit: "hours", base: 10.11665, quantity: 8, ratePercent: 0 }
    }
  ]);
  assert.equal(result.reviewed[0].expectedAmount, 44.96);
  assert.equal(result.reviewed[0].status, "arithmetic-match");
  assert.equal(result.reviewed[1].expectedAmount, 80.93);
  assert.equal(result.reviewed[1].status, "arithmetic-difference-review");
  assert.equal(result.discrepancies.length, 1);
});


test("preserves unit prices separately from percentage rates in the ledger", () => {
  const ledger = buildPayrollLedger([
    row({
      amount: 472.75,
      unitRate: 11.67295,
      unitRateSource: "SECURPOL-ZUCCHETTI-exact-line-evidence-v1",
      rate: null,
      quantity: 40.5
    })
  ]);
  assert.equal(ledger.rows[0].unitRate, 11.67295);
  assert.equal(ledger.rows[0].unitRateSource, "SECURPOL-ZUCCHETTI-exact-line-evidence-v1");
  assert.equal(ledger.rows[0].rate, null);
});
