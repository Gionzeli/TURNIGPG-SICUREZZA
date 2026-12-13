import test from "node:test";
import assert from "node:assert/strict";
import { calculateEmployeeTaxReliefs2026 } from "../../src/payroll/italian-employee-tax-reliefs-2026.js";

const eligible = true;

test("calculates standard employee deduction up to 15000 with annual work period", () => {
  const result = calculateEmployeeTaxReliefs2026({
    totalIncome: 14000,
    employmentIncome: 14000,
    employmentDays: 365,
    employeeCategoryEligible: eligible
  });
  assert.equal(result.employmentDeduction.proratedAmount, 1955);
  assert.equal(result.additionalEmploymentDeduction.proratedAmount, 0);
  assert.equal(result.nonTaxableEmploymentSum.ratePercent, 5.3);
  assert.equal(result.nonTaxableEmploymentSum.amount, 742);
});

test("prorates ordinary employee deduction for a part-year employment", () => {
  const result = calculateEmployeeTaxReliefs2026({
    totalIncome: 14000,
    employmentIncome: 3500,
    employmentDays: 182,
    employeeCategoryEligible: eligible
  });
  assert.equal(result.employmentDeduction.proratedAmount, 974.76);
  assert.equal(result.nonTaxableEmploymentSum.ratePercent, 7.1);
  assert.equal(result.nonTaxableEmploymentSum.amount, 248.5);
});

test("applies the 1190 euro declining formula between 15000 and 28000", () => {
  const result = calculateEmployeeTaxReliefs2026({
    totalIncome: 20000,
    employmentIncome: 20000,
    employmentDays: 365,
    employeeCategoryEligible: eligible
  });
  assert.equal(result.employmentDeduction.proratedAmount, 2642.21);
  assert.equal(result.additionalEmploymentDeduction.proratedAmount, 0);
  assert.equal(result.nonTaxableEmploymentSum.eligible, true);
});

test("applies 1000 euro additional deduction from over 20000 to 32000", () => {
  const result = calculateEmployeeTaxReliefs2026({
    totalIncome: 30000,
    employmentIncome: 30000,
    employmentDays: 365,
    employeeCategoryEligible: eligible
  });
  assert.equal(result.additionalEmploymentDeduction.proratedAmount, 1000);
  assert.equal(result.employmentDeduction.proratedAmount, 1801.19);
  assert.equal(result.employmentDeduction.includes65EuroIncrease, true);
});

test("declines the additional deduction linearly between 32000 and 40000", () => {
  const result = calculateEmployeeTaxReliefs2026({
    totalIncome: 36000,
    employmentIncome: 36000,
    employmentDays: 365,
    employeeCategoryEligible: eligible
  });
  assert.equal(result.additionalEmploymentDeduction.proratedAmount, 500);
  assert.equal(result.employmentDeduction.proratedAmount, 1215.33);
});

test("no ordinary employee deduction above 50000", () => {
  const result = calculateEmployeeTaxReliefs2026({
    totalIncome: 52000,
    employmentIncome: 52000,
    employmentDays: 365,
    employeeCategoryEligible: eligible
  });
  assert.equal(result.employmentDeduction.proratedAmount, 0);
  assert.equal(result.additionalEmploymentDeduction.proratedAmount, 0);
});

test("does not grant non-taxable sum above total income threshold", () => {
  const result = calculateEmployeeTaxReliefs2026({
    totalIncome: 20000.01,
    employmentIncome: 20000.01,
    employmentDays: 365,
    employeeCategoryEligible: eligible
  });
  assert.equal(result.nonTaxableEmploymentSum.amount, 0);
});

test("requires explicit eligibility and valid employment days", () => {
  assert.throws(() => calculateEmployeeTaxReliefs2026({
    totalIncome: 15000,
    employmentIncome: 15000,
    employmentDays: 365
  }), /non confermato/);
  assert.throws(() => calculateEmployeeTaxReliefs2026({
    totalIncome: 15000,
    employmentIncome: 15000,
    employmentDays: 366,
    employeeCategoryEligible: eligible
  }), /Giorni di lavoro/);
});


test("applies the permanent-contract statutory minimum after proration", () => {
  const result = calculateEmployeeTaxReliefs2026({
    totalIncome: 3000,
    employmentIncome: 3000,
    employmentDays: 30,
    employmentType: "permanent",
    employeeCategoryEligible: eligible
  });
  assert.equal(result.employmentDeduction.proratedBeforeMinimum, 160.51);
  assert.equal(result.employmentDeduction.statutoryMinimumApplied, true);
  assert.equal(result.employmentDeduction.proratedAmount, 690);
});

test("applies the fixed-term statutory minimum after proration", () => {
  const result = calculateEmployeeTaxReliefs2026({
    totalIncome: 3000,
    employmentIncome: 3000,
    employmentDays: 30,
    employmentType: "fixed-term",
    employeeCategoryEligible: eligible
  });
  assert.equal(result.employmentDeduction.statutoryMinimumApplied, true);
  assert.equal(result.employmentDeduction.proratedAmount, 1380);
});


test("does not grant employee deductions when there is no employment income", () => {
  const result = calculateEmployeeTaxReliefs2026({
    totalIncome: 12000,
    employmentIncome: 0,
    employmentDays: 0,
    employeeCategoryEligible: eligible
  });
  assert.equal(result.employmentDeduction.annualUnproratedAmount, 0);
  assert.equal(result.employmentDeduction.proratedAmount, 0);
  assert.equal(result.employmentDeduction.includes65EuroIncrease, false);
  assert.equal(result.additionalEmploymentDeduction.proratedAmount, 0);
  assert.equal(result.nonTaxableEmploymentSum.amount, 0);
});


test("does not grant the 1000 euro additional employment deduction without employment income", () => {
  const result = calculateEmployeeTaxReliefs2026({
    totalIncome: 30000,
    employmentIncome: 0,
    employmentDays: 0,
    employeeCategoryEligible: eligible
  });
  assert.equal(result.additionalEmploymentDeduction.annualUnproratedAmount, 0);
  assert.equal(result.additionalEmploymentDeduction.proratedAmount, 0);
  assert.equal(result.totalEmployeeTaxDeductions, 0);
});
