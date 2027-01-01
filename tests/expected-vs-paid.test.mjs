import test from "node:test";
import assert from "node:assert/strict";
import { compareExpectedPayrollItems } from "../src/core/payroll/expected-vs-paid.mjs";

const profile = { ccnl: "HV17", section: "gpg", level: "4" };
const expected = [{
  id: "base-l4-2026", code: "base_pay", label: "Paga base",
  amountCents: 146888, status: "source_verified", ccnl: "HV17",
  section: "gpg", level: "4", effectiveFrom: "2026-01-01",
  evidence: "Test sintetico: tabella contrattuale verificata"
}];

test("matches a verified expected item against the paid payslip line", () => {
  const result = compareExpectedPayrollItems({
    expectedItems: expected, paidLines: [{ code: "base_pay", label: "Paga base", competence: 1468.88 }],
    profile, competenceDate: "2026-09-01"
  });
  assert.equal(result.status, "matched");
  assert.equal(result.items[0].expected, 1468.88);
  assert.equal(result.items[0].paid, 1468.88);
  assert.equal(result.items[0].difference, 0);
});

test("flags a difference and a missing expected item", () => {
  const result = compareExpectedPayrollItems({
    expectedItems: expected, paidLines: [{ code: "base_pay", label: "Paga base", competence: 1400 }],
    profile, competenceDate: "2026-09-01"
  });
  assert.equal(result.status, "attention");
  assert.equal(result.items[0].status, "amount_difference");
  assert.equal(result.items[0].difference, -68.88);
  const missing = compareExpectedPayrollItems({
    expectedItems: expected, paidLines: [], profile, competenceDate: "2026-09-01"
  });
  assert.equal(missing.items[0].status, "missing_from_payslip");
});

test("never treats observed or pending amounts as verified expectations", () => {
  const result = compareExpectedPayrollItems({
    expectedItems: [
      ...expected,
      { code: "seniority_step", label: "Scatti", amountCents: 8452, status: "user_confirmed" },
      { code: "allowance", label: "Indennità", amountCents: null, status: "pending_verification" }
    ],
    paidLines: [{ code: "base_pay", label: "Paga base", competence: 1468.88 }],
    profile, competenceDate: "2026-09-01"
  });
  assert.equal(result.comparedCount, 1);
  assert.equal(result.items.length, 1);
  assert.equal(result.unverifiedPaidLines.length, 0);
});

test("does not compare a rule outside its validity dates or profile", () => {
  const result = compareExpectedPayrollItems({
    expectedItems: expected, paidLines: [], profile, competenceDate: "2025-12-01"
  });
  assert.equal(result.status, "no_verified_expectations");
  assert.equal(result.comparedCount, 0);
});


test("compares user-confirmed meal voucher benefits with the payslip benefit column", () => {
  const result = compareExpectedPayrollItems({
    profile,
    competenceDate: "2026-09-01",
    expectedItems: [{
      code: "meal_voucher",
      label: "Buoni pasto",
      amountCents: 6877,
      domain: "benefit",
      paidField: "benefit",
      matchLabelIncludes: ["buoni pasto", "ticket restaurant"],
      status: "user_confirmed",
      effectiveFrom: "2026-09-01",
      evidence: "Importo confermato dall'utente e riscontrato nel cedolino campione."
    }],
    paidLines: [{
      code: "001226",
      label: "Buoni pasto CIT BARI BAT",
      competence: null,
      withholding: null,
      benefit: 68.77
    }]
  });
  assert.equal(result.status, "matched");
  assert.equal(result.items[0].expected, 68.77);
  assert.equal(result.items[0].paid, 68.77);
  assert.equal(result.items[0].paidField, "benefit");
  assert.equal(result.items[0].basisStatus, "user_confirmed");
});


test("matches the HV17 Sunday allowance to the printed G4 payslip code 000293", () => {
  const result = compareExpectedPayrollItems({
    profile,
    competenceDate: "2026-12-01",
    expectedItems: [{
      code: "sunday_allowance",
      matchCodes: ["000293"],
      label: "Indennità lavoro domenicale",
      matchLabelIncludes: ["ind lav domenic"],
      amountCents: 2556,
      status: "source_verified",
      ccnl: "HV17",
      section: "gpg",
      level: "4",
      effectiveFrom: "2026-01-01"
    }],
    paidLines: [{
      code: "000293",
      label: "IND.LAV.DOMENICA",
      competence: 35.50
    }]
  });
  assert.equal(result.status, "informational");
  assert.equal(result.items[0].status, "paid_more_than_expected");
  assert.equal(result.items[0].expected, 25.56);
  assert.equal(result.items[0].paid, 35.50);
  assert.equal(result.items[0].difference, 9.94);
  assert.deepEqual(result.items[0].matchedLines, ["IND.LAV.DOMENICA"]);
});


test("does not flag a paid amount above a verified expectation as an underpayment", () => {
  const result = compareExpectedPayrollItems({
    profile,
    competenceDate: "2026-12-01",
    expectedItems: [{
      code: "meal_voucher", label: "Buoni pasto", amountCents: 11109,
      domain: "benefit", paidField: "benefit", matchLabelIncludes: ["buoni pasto"],
      status: "user_confirmed", effectiveFrom: "2026-12-01"
    }],
    paidLines: [{ code: "001226", label: "Buoni pasto CIT BARI BAT", benefit: 126.96 }]
  });
  assert.equal(result.status, "informational");
  assert.equal(result.items[0].status, "paid_more_than_expected");
  assert.equal(result.items[0].difference, 15.87);
});
