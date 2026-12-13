import test from "node:test";
import assert from "node:assert/strict";
import { calculateTrattamentoIntegrativo2026 } from "../../src/payroll/italian-treatment-integrativo-2026.js";

test("up to 15000 grants annual 1200 prorated when gross tax exceeds reduced employment deduction", () => {
  const result = calculateTrattamentoIntegrativo2026({
    totalIncome: 14000,
    employmentIncome: 14000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    employmentGrossTax: 3220,
    employmentDeduction: 1955
  });
  assert.equal(result.annualEntitlement, 1200);
  assert.equal(result.route, "income-up-to-15000");
});

test("up to 15000 does not grant treatment when tax is below the statutory threshold", () => {
  const result = calculateTrattamentoIntegrativo2026({
    totalIncome: 12000,
    employmentIncome: 12000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    employmentGrossTax: 250,
    employmentDeduction: 1955
  });
  assert.equal(result.annualEntitlement, 0);
  assert.equal(result.eligible, false);
});

test("treatment up to 15000 is prorated to work days", () => {
  const result = calculateTrattamentoIntegrativo2026({
    totalIncome: 14000,
    employmentIncome: 7000,
    employmentDays: 182,
    employmentCategoryEligible: true,
    employmentGrossTax: 1610,
    employmentDeduction: 974.82
  });
  assert.equal(result.annualEntitlement, 598.36);
});

test("income between 15000 and 28000 uses only explicitly provided eligible deductions", () => {
  const result = calculateTrattamentoIntegrativo2026({
    totalIncome: 22000,
    employmentIncome: 22000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    employmentGrossTax: 5060,
    employmentDeduction: 1910 + 1190 * (6000 / 13000),
    totalGrossTax: 5060,
    qualifyingDeductionsBeyondEmployment: 6000
  });
  assert.equal(result.annualEntitlement, 1200);
  assert.equal(result.route, "income-15000-to-28000");
});

test("between 15000 and 28000 limits treatment to excess qualifying deductions over gross tax", () => {
  const result = calculateTrattamentoIntegrativo2026({
    totalIncome: 25000,
    employmentIncome: 25000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    employmentGrossTax: 5750,
    employmentDeduction: 1910 + 1190 * (3000 / 13000),
    totalGrossTax: 5750,
    qualifyingDeductionsBeyondEmployment: 4000
  });
  assert.equal(result.annualEntitlement, 434.62);
});

test("reconciles amounts already paid and reports potential recovery separately", () => {
  const result = calculateTrattamentoIntegrativo2026({
    totalIncome: 14000,
    employmentIncome: 14000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    employmentGrossTax: 3220,
    employmentDeduction: 1955,
    alreadyPaid: 800
  });
  assert.equal(result.balanceToPay, 400);
  const overpaid = calculateTrattamentoIntegrativo2026({
    totalIncome: 12000,
    employmentIncome: 12000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    employmentGrossTax: 250,
    employmentDeduction: 1955,
    alreadyPaid: 500
  });
  assert.equal(overpaid.amountPotentiallyToRecover, 500);
});

test("does not guess missing qualifying deductions for income over 15000", () => {
  assert.throws(() => calculateTrattamentoIntegrativo2026({
    totalIncome: 18000,
    employmentIncome: 18000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    employmentGrossTax: 4140,
    employmentDeduction: 1955
  }), /imposta lorda complessiva e detrazioni ulteriori/);
});

test("requires explicit eligible employment category and valid days", () => {
  assert.throws(() => calculateTrattamentoIntegrativo2026({
    totalIncome: 14000,
    employmentIncome: 14000,
    employmentDays: 365,
    employmentGrossTax: 3220,
    employmentDeduction: 1955
  }), /Categoria di reddito ammessa/);
  assert.throws(() => calculateTrattamentoIntegrativo2026({
    totalIncome: 14000,
    employmentIncome: 14000,
    employmentDays: 366,
    employmentCategoryEligible: true,
    employmentGrossTax: 3220,
    employmentDeduction: 1955
  }), /Giorni di lavoro/);
});
