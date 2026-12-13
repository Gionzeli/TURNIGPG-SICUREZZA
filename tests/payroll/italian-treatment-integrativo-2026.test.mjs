import test from "node:test";
import assert from "node:assert/strict";
import { calculateTrattamentoIntegrativo2026 } from "../../src/payroll/italian-treatment-integrativo-2026.js";

test("up to 15000 grants annual 1200 prorated when gross tax exceeds reduced employment deduction", () => {
  const result = calculateTrattamentoIntegrativo2026({
    incomeBaseForTreatmentIntegrativo: 14000,
    incomeBaseReviewed: true,
    employmentIncome: 14000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    alreadyPaid: 0,
    employmentGrossTax: 3220,
    employmentDeduction: 1955
  });
  assert.equal(result.annualEntitlement, 1200);
  assert.equal(result.route, "income-up-to-15000");
});

test("up to 15000 does not grant treatment when tax is below the statutory threshold", () => {
  const result = calculateTrattamentoIntegrativo2026({
    incomeBaseForTreatmentIntegrativo: 12000,
    incomeBaseReviewed: true,
    employmentIncome: 12000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    alreadyPaid: 0,
    employmentGrossTax: 250,
    employmentDeduction: 1955
  });
  assert.equal(result.annualEntitlement, 0);
  assert.equal(result.eligible, false);
});

test("treatment up to 15000 is prorated to work days", () => {
  const result = calculateTrattamentoIntegrativo2026({
    incomeBaseForTreatmentIntegrativo: 14000,
    incomeBaseReviewed: true,
    employmentIncome: 7000,
    employmentDays: 182,
    employmentCategoryEligible: true,
    alreadyPaid: 0,
    employmentGrossTax: 1610,
    employmentDeduction: 974.82
  });
  assert.equal(result.annualEntitlement, 598.36);
});

test("income between 15000 and 28000 uses only explicitly provided eligible deductions", () => {
  const result = calculateTrattamentoIntegrativo2026({
    incomeBaseForTreatmentIntegrativo: 22000,
    incomeBaseReviewed: true,
    employmentIncome: 22000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    alreadyPaid: 0,
    employmentGrossTax: 5060,
    employmentDeduction: 1910 + 1190 * (6000 / 13000),
    totalGrossTax: 5060,
    qualifyingDeductionsBeyondEmployment: { familyDeductions: 6000, agriculturalLoanInterestDeductions: 0, principalResidenceMortgageInterestDeductions: 0, legacyBuildingAndEnergyInstallmentDeductions: 0, otherLegacyInstallmentDeductions: 0 }
  });
  assert.equal(result.annualEntitlement, 1200);
  assert.equal(result.route, "income-15000-to-28000");
});

test("between 15000 and 28000 limits treatment to excess qualifying deductions over gross tax", () => {
  const result = calculateTrattamentoIntegrativo2026({
    incomeBaseForTreatmentIntegrativo: 25000,
    incomeBaseReviewed: true,
    employmentIncome: 25000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    alreadyPaid: 0,
    employmentGrossTax: 5750,
    employmentDeduction: 1910 + 1190 * (3000 / 13000),
    totalGrossTax: 5750,
    qualifyingDeductionsBeyondEmployment: { familyDeductions: 4000, agriculturalLoanInterestDeductions: 0, principalResidenceMortgageInterestDeductions: 0, legacyBuildingAndEnergyInstallmentDeductions: 0, otherLegacyInstallmentDeductions: 0 }
  });
  assert.equal(result.annualEntitlement, 434.62);
});

test("the 15000-28000 route also requires the preliminary employment-tax capacity condition", () => {
  const result = calculateTrattamentoIntegrativo2026({
    incomeBaseForTreatmentIntegrativo: 22000,
    incomeBaseReviewed: true,
    employmentIncome: 22000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    employmentGrossTax: 2000,
    employmentDeduction: 1910 + 1190 * (6000 / 13000),
    totalGrossTax: 7000,
    qualifyingDeductionsBeyondEmployment: {
      familyDeductions: 9000,
      agriculturalLoanInterestDeductions: 0,
      principalResidenceMortgageInterestDeductions: 0,
      legacyBuildingAndEnergyInstallmentDeductions: 0,
      otherLegacyInstallmentDeductions: 0
    },
    alreadyPaid: 0
  });
  assert.equal(result.employmentCapienzaConditionMet, false);
  assert.equal(result.annualEntitlement, 0);
  assert.equal(result.balanceToPay, 0);
});

test("reconciles amounts already paid and reports potential recovery separately", () => {
  const result = calculateTrattamentoIntegrativo2026({
    incomeBaseForTreatmentIntegrativo: 14000,
    incomeBaseReviewed: true,
    employmentIncome: 14000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    employmentGrossTax: 3220,
    employmentDeduction: 1955,
    alreadyPaid: 800
  });
  assert.equal(result.balanceToPay, 400);
  const overpaid = calculateTrattamentoIntegrativo2026({
    incomeBaseForTreatmentIntegrativo: 12000,
    incomeBaseReviewed: true,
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
    incomeBaseForTreatmentIntegrativo: 18000,
    incomeBaseReviewed: true,
    employmentIncome: 18000,
    employmentDays: 365,
    employmentCategoryEligible: true,
    alreadyPaid: 0,
    employmentGrossTax: 4140,
    employmentDeduction: 1955,
    totalGrossTax: 4140,
    qualifyingDeductionsBeyondEmployment: { familyDeductions: 0 }
  }), /Voce di detrazione ammessa mancante/);
});

test("requires explicit eligible employment category and valid days", () => {
  assert.throws(() => calculateTrattamentoIntegrativo2026({
    incomeBaseForTreatmentIntegrativo: 14000,
    employmentIncome: 14000,
    incomeBaseReviewed: true,
    employmentDays: 365,
    employmentGrossTax: 3220,
    employmentDeduction: 1955,
    alreadyPaid: 0
  }), /Categoria di reddito ammessa/);
  assert.throws(() => calculateTrattamentoIntegrativo2026({
    incomeBaseForTreatmentIntegrativo: 14000,
    incomeBaseReviewed: true,
    employmentIncome: 14000,
    employmentDays: 366,
    employmentCategoryEligible: true,
    alreadyPaid: 0,
    employmentGrossTax: 3220,
    employmentDeduction: 1955
  }), /Giorni di lavoro/);
});
