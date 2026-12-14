import test from "node:test";
import assert from "node:assert/strict";
import { buildMonthlyNetInputFromLedger, proposeSecurpolNetLedgerReview, proposeG4NetLedgerReview } from "../../src/payroll/payroll-net-ledger-bridge.js";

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


test("proposes only exact known Securpol net roles and keeps benefits for human review", () => {
  const result = proposeSecurpolNetLedgerReview({
    rows: [
      { code: "Z00001", label: "Retribuzione", role: "ordinary-pay", category: "competence" },
      { code: "Z00000", label: "Contributo IVS", role: "ivs-employee-contribution", category: "employee-social-contribution" },
      { code: "F03020", label: "Ritenute IRPEF", role: "net-irpef-withheld", category: "withholding" },
      { code: "001226", label: "Buoni pasto", role: "meal-voucher", category: "benefit" },
      { code: "X01", label: "Voce nuova", role: "new-role", category: "competence" }
    ]
  });
  assert.equal(result.status, "review-required");
  assert.ok(result.roleMap.grossCashCompetences.includes("ordinary-pay"));
  assert.ok(result.roleMap.employeeSocialContributions.includes("ivs-employee-contribution"));
  assert.ok(result.roleMap.irpefWithheld.includes("net-irpef-withheld"));
  assert.ok(result.unresolvedRoles.some(row => row.role === "meal-voucher"));
  assert.ok(result.unresolvedRoles.some(row => row.role === "new-role"));
  assert.deepEqual(result.benefitTreatmentByRole, {});
});

test("Securpol proposal never treats tax bases, employer contributions or deductions as net cash", () => {
  const result = proposeSecurpolNetLedgerReview({
    rows: [
      { code: "F02000", role: "income-taxable-base", category: "tax-base" },
      { code: "F02010", role: "gross-irpef", category: "tax" },
      { code: "F02500", role: "employee-tax-deduction", category: "tax-deduction" },
      { code: "000729", role: "employer-health-fund", category: "employer-contribution" }
    ]
  });
  assert.equal(result.status, "proposal-ready-for-human-review");
  assert.ok(result.excludedRoles.includes("income-taxable-base"));
  assert.ok(result.excludedRoles.includes("gross-irpef"));
  assert.ok(result.excludedRoles.includes("employee-tax-deduction"));
  assert.ok(result.excludedRoles.includes("employer-health-fund"));
});


test("proposes only verified G4 cash roles and excludes accrued or tax-base items", () => {
  const result = proposeG4NetLedgerReview({
    rows: [
      { code: "8002", label: "LAVORO ORDINARIO (giorni)", role: "ordinary-pay-days", category: "competence" },
      { code: "8019", label: "LAV. STRAORD. NOTT.35%", role: "night-overtime-35", category: "competence" },
      { code: "173", label: "QUATTORDICESIMA RES.MESE", role: "fourteenth-month-accrual", category: "informational" },
      { code: "9191", label: "QUOTA TFR MESE INPS", role: "monthly-tfr-accrual", category: "informational" },
      { code: "9824", label: "SOMMA ART.1 C.4 L.207/24", role: "statutory-additional-sum", category: "benefit" },
      { code: "9837", label: "IMPONIBILE 5%", role: "substitute-taxable-base-5", category: "tax-base" },
      { code: "9838", label: "IMPOSTA SOST. 5%", role: "substitute-tax-5", category: "tax" },
      { code: "X01", label: "Voce nuova", role: "unknown-g4-role", category: "competence" }
    ]
  });
  assert.equal(result.status, "review-required");
  assert.ok(result.roleMap.grossCashCompetences.includes("ordinary-pay-days"));
  assert.ok(result.roleMap.grossCashCompetences.includes("night-overtime-35"));
  assert.ok(result.excludedRoles.includes("fourteenth-month-accrual"));
  assert.ok(result.excludedRoles.includes("monthly-tfr-accrual"));
  assert.ok(result.excludedRoles.includes("substitute-taxable-base-5"));
  assert.ok(result.roleMap.substituteTaxesWithheld.includes("substitute-tax-5"));
  assert.ok(result.unresolvedRoles.some(row => row.role === "statutory-additional-sum"));
  assert.ok(result.unresolvedRoles.some(row => row.role === "unknown-g4-role"));
  assert.deepEqual(result.benefitTreatmentByRole, {});
});
