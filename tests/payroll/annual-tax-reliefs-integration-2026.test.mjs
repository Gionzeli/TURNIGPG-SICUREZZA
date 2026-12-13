import test from "node:test";
import assert from "node:assert/strict";
import { calculateEmployeeTaxReliefs2026 } from "../../src/payroll/italian-employee-tax-reliefs-2026.js";
import { reconcileAnnualPayrollSettlementWithEmployeeReliefs2026 } from "../../src/payroll/annual-tax-reconciliation-2026.js";

const annualSettlementAmounts = {
  grossIrpefBeforeDeductions: 7000,
  otherAdmittedTaxCredits: 300,
  expectedRegionalAddizionale: 500,
  expectedMunicipalAddizionale: 200,
  expectedEmployeeSocialContribution: 2500,
  expectedSubstituteTaxes: 100,
  treatmentIntegrativoEntitlement: 1200,
  withheldIrpef: 3800,
  withheldRegionalAddizionale: 450,
  withheldMunicipalAddizionale: 200,
  withheldEmployeeSocialContribution: 2500,
  withheldSubstituteTaxes: 100,
  treatmentIntegrativoAlreadyPaid: 900
};

function reliefs(overrides = {}) {
  return calculateEmployeeTaxReliefs2026({
    totalIncome: 30000,
    employmentIncome: 30000,
    employmentDays: 365,
    employeeCategoryEligible: true,
    ...overrides
  });
}

test("passes reviewed ordinary deduction and separate 1000 euro deduction into annual IRPEF exactly once", () => {
  const employeeTaxReliefs = reliefs();
  const result = reconcileAnnualPayrollSettlementWithEmployeeReliefs2026({
    employeeTaxReliefs,
    annualSettlementAmounts
  });
  assert.equal(result.irpef.employeeWorkTaxDeduction, 1801.19);
  assert.equal(result.irpef.additionalEmployeeTaxDeduction, 1000);
  assert.equal(result.appliedEmployeeTaxReliefs.total, 2801.19);
  assert.equal(result.appliedEmployeeTaxReliefs.includes65EuroIncrease, true);
  assert.equal(result.deductionIntegrationStatus, "reviewed-reliefs-applied-once");
  assert.equal(result.irpef.netExpected, 3898.81);
});

test("rejects manual deduction fields that could duplicate the reviewed reliefs", () => {
  assert.throws(() => reconcileAnnualPayrollSettlementWithEmployeeReliefs2026({
    employeeTaxReliefs: reliefs(),
    annualSettlementAmounts: {
      ...annualSettlementAmounts,
      employeeWorkTaxDeduction: 1801.19
    }
  }), /Non inserire manualmente le detrazioni/);
});

test("rejects relief totals that do not equal their component amounts", () => {
  const invalid = {
    ...reliefs(),
    totalEmployeeTaxDeductions: 999
  };
  assert.throws(() => reconcileAnnualPayrollSettlementWithEmployeeReliefs2026({
    employeeTaxReliefs: invalid,
    annualSettlementAmounts
  }), /Totale detrazioni non coerente/);
});

test("rejects relief calculations for another tax year", () => {
  assert.throws(() => reconcileAnnualPayrollSettlementWithEmployeeReliefs2026({
    employeeTaxReliefs: { ...reliefs(), taxYear: 2025 },
    annualSettlementAmounts
  }), /non valide o non verificate/);
});
