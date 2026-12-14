import test from "node:test";
import assert from "node:assert/strict";
import { buildMonthlyNetInputFromLedger } from "../../src/payroll/payroll-net-ledger-bridge.js";

const fields = {
  grossCashCompetences: ["ordinary-pay"],
  nonTaxableReimbursements: ["meal-voucher"],
  employeeSocialContributions: ["ivs-employee-contribution"],
  irpefWithheld: ["net-irpef-withheld"],
  regionalAddizionaleWithheld: ["regional-additional-tax"],
  municipalAddizionaleWithheld: ["municipal-additional-tax"],
  substituteTaxesWithheld: ["substitute-tax"],
  otherWithholdings: ["salary-assignment"],
  otherCredits: ["other-credit"],
  advancesAlreadyPaid: ["advance"]
};
const rows = [
  ["ordinary-pay", "competence", 1500],
  ["meal-voucher", "benefit", 40],
  ["ivs-employee-contribution", "employee-social-contribution", -138],
  ["net-irpef-withheld", "withholding", -100],
  ["regional-additional-tax", "withholding", -15],
  ["municipal-additional-tax", "withholding", -5],
  ["substitute-tax", "tax", -10],
  ["salary-assignment", "withholding", -50],
  ["other-credit", "benefit", 5],
  ["advance", "withholding", -20],
  ["taxable-base", "tax-base", 1600]
].map(([role, category, amount]) => ({
  role, category, amount, amountParseStatus: "parsed", duplicateCandidate: false
}));
const ledger = { rows, duplicateGroups: [] };
const excludedRoles = ["taxable-base"];

test("builds net inputs from explicitly mapped ledger roles and normalizes deduction signs", () => {
  const result = buildMonthlyNetInputFromLedger(ledger, {
    roleMap: fields, excludedRoles, benefitTreatmentByRole: { "meal-voucher": "non-taxable-reimbursement", "other-credit": "cash-credit" }, allPayrollRowsReviewed: true, duplicatesResolved: true
  });
  assert.equal(result.status, "ready-for-net-calculation");
  assert.equal(result.input.grossCashCompetences, 1500);
  assert.equal(result.input.employeeSocialContributions, 138);
  assert.equal(result.input.irpefWithheld, 100);
  assert.equal(result.input.otherWithholdings, 50);
  assert.equal(result.input.nonTaxableReimbursements, 40);
  assert.equal(result.input.advancesAlreadyPaid, 20);
});

test("blocks unmapped, unclassified and unreadable ledger rows", () => {
  const result = buildMonthlyNetInputFromLedger({
    rows: [...rows, { role: "unknown-role", category: "unclassified", amount: null, amountParseStatus: "unparsed" }],
    duplicateGroups: []
  }, { roleMap: fields, excludedRoles, allPayrollRowsReviewed: true, duplicatesResolved: true });
  assert.equal(result.input, null);
  assert.equal(result.status, "review-required");
  assert.ok(result.unresolved.some(item => item.includes("non leggibili")));
  assert.ok(result.unresolved.some(item => item.includes("senza causale")));
});

test("blocks duplicate candidates and unresolved review confirmations", () => {
  const result = buildMonthlyNetInputFromLedger({
    rows: [...rows, { ...rows[0], duplicateCandidate: true }],
    duplicateGroups: [{ count: 2 }]
  }, { roleMap: fields, excludedRoles, allPayrollRowsReviewed: false, duplicatesResolved: false });
  assert.equal(result.input, null);
  assert.equal(result.status, "review-required");
  assert.ok(result.unresolved.some(item => item.includes("duplicati")));
});

test("blocks category mismatches and negative competence amounts", () => {
  const mismatched = rows.map(row => row.role === "ordinary-pay"
    ? { ...row, category: "withholding" }
    : row);
  const result = buildMonthlyNetInputFromLedger({
    rows: mismatched, duplicateGroups: []
  }, { roleMap: fields, excludedRoles, allPayrollRowsReviewed: true, duplicatesResolved: true });
  assert.equal(result.input, null);
  assert.ok(result.unresolved.some(item => item.includes("Categoria contabile incompatibile")));
});


test("blocks meal vouchers and other benefits without an explicit economic treatment", () => {
  const result = buildMonthlyNetInputFromLedger(ledger, {
    roleMap: fields, excludedRoles,
    allPayrollRowsReviewed: true, duplicatesResolved: true
  });
  assert.equal(result.input, null);
  assert.ok(result.unresolved.some(item => item.includes("Trattamento economico/fiscale del benefit non verificato")));
});

test("allows a non-cash benefit only when explicitly excluded", () => {
  const roleMap = { ...fields, nonTaxableReimbursements: [] };
  const excluded = [...excludedRoles, "meal-voucher"];
  const result = buildMonthlyNetInputFromLedger(ledger, {
    roleMap, excludedRoles: excluded,
    benefitTreatmentByRole: { "meal-voucher": "non-cash-benefit", "other-credit": "cash-credit" },
    allPayrollRowsReviewed: true, duplicatesResolved: true
  });
  assert.equal(result.status, "ready-for-net-calculation");
  assert.equal(result.input.nonTaxableReimbursements, 0);
});
