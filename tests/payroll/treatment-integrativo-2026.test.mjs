import test from "node:test";
import assert from "node:assert/strict";
import { calculateTreatmentIntegrativo2026 } from "../../src/payroll/treatment-integrativo-2026.js";

const base = {
  incomeBaseForTreatmentIntegrativo: 14000,
  grossTaxOnEligibleEmploymentIncome: 2500,
  art13EmployeeDeduction: 1955,
  employmentDays: 365,
  treatmentIntegrativoAlreadyPaid: 600,
  eligibleEmploymentCategoryConfirmed: true,
  incomeBaseReviewed: true
};

test("2026 low-income treatment integrativo applies the 75 euro annual adjustment and compares with gross tax", () => {
  const result = calculateTreatmentIntegrativo2026(base);
  assert.equal(result.lowIncomeEligibilityThreshold, 1880);
  assert.equal(result.entitlement, 1200);
  assert.equal(result.alreadyPaid, 600);
  assert.equal(result.balance, 600);
  assert.equal(result.balanceMeaning, "possible-additional-credit");
  assert.equal(result.legalEligibilityDetermined, false);
});

test("2026 low-income treatment integrativo is prorated to the distinct employment days", () => {
  const result = calculateTreatmentIntegrativo2026({
    ...base,
    employmentDays: 182,
    treatmentIntegrativoAlreadyPaid: 0
  });
  assert.equal(result.entitlement, 598.36);
  assert.equal(result.lowIncomeEligibilityThreshold, 1917.60);
});

test("2026 low-income treatment integrativo is not granted when gross tax does not exceed the adjusted art. 13 deduction", () => {
  const result = calculateTreatmentIntegrativo2026({
    ...base,
    grossTaxOnEligibleEmploymentIncome: 1880,
    treatmentIntegrativoAlreadyPaid: 100
  });
  assert.equal(result.entitlement, 0);
  assert.equal(result.balance, -100);
  assert.equal(result.balanceMeaning, "possible-recovery");
});

test("the 15000 to 28000 euro band is not guessed without the complete qualifying deductions", () => {
  const result = calculateTreatmentIntegrativo2026({
    ...base,
    incomeBaseForTreatmentIntegrativo: 22000
  });
  assert.equal(result.status, "requires-qualifying-deductions-review");
  assert.equal(result.entitlement, null);
  assert.equal(result.balance, null);
});

test("income above 28000 is outside ordinary treatment integrativo eligibility", () => {
  const result = calculateTreatmentIntegrativo2026({
    ...base,
    incomeBaseForTreatmentIntegrativo: 30000,
    treatmentIntegrativoAlreadyPaid: 1200
  });
  assert.equal(result.entitlement, 0);
  assert.equal(result.balance, -1200);
});

test("unreviewed income base blocks any credit or recovery estimate", () => {
  const result = calculateTreatmentIntegrativo2026({
    ...base,
    incomeBaseReviewed: false
  });
  assert.equal(result.status, "review-required");
  assert.equal(result.entitlement, null);
  assert.equal(result.balance, null);
});

test("missing eligibility confirmation and malformed days are rejected", () => {
  assert.throws(() => calculateTreatmentIntegrativo2026({
    ...base,
    eligibleEmploymentCategoryConfirmed: null
  }), /Conferme/);
  assert.throws(() => calculateTreatmentIntegrativo2026({
    ...base,
    employmentDays: 366
  }), /Giorni/);
});
