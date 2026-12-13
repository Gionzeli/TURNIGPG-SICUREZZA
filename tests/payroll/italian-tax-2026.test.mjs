import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateAnnualTax2026,
  calculateEmployeeSocialContribution,
  calculateProgressiveTax,
  calculate2026SubstituteTax,
  EMILIA_ROMAGNA_REGIONAL_TAX_2026,
  IRPEF_BRACKETS_2026
} from "../../src/payroll/italian-tax-2026.js";

test("2026 IRPEF uses 23%, 33%, 43% marginal brackets", () => {
  assert.equal(calculateProgressiveTax(28000, IRPEF_BRACKETS_2026), 6440);
  assert.equal(calculateProgressiveTax(50000, IRPEF_BRACKETS_2026), 13700);
  assert.equal(calculateProgressiveTax(60000, IRPEF_BRACKETS_2026), 18000);
});

test("Emilia-Romagna 2026 regional addizionale uses the published four brackets", () => {
  assert.equal(calculateProgressiveTax(15000, EMILIA_ROMAGNA_REGIONAL_TAX_2026), 199.5);
  assert.equal(calculateProgressiveTax(30000, EMILIA_ROMAGNA_REGIONAL_TAX_2026), 506);
});

test("annual tax leaves municipality and tax credits unresolved unless configured", () => {
  const result = calculateAnnualTax2026({
    taxableIncome: 30000,
    regionalBrackets: EMILIA_ROMAGNA_REGIONAL_TAX_2026
  });
  assert.equal(result.irpefGrossBeforeDeductions, 7100);
  assert.equal(result.regionalAddizionale, 496.5);
  assert.equal(result.municipalAddizionale, null);
  assert.equal(result.netIrpef, null);
});

test("employee INPS contribution requires explicit employee rate", () => {
  assert.throws(() => calculateEmployeeSocialContribution({ taxableContributionBase: 1000 }), /Aliquota lavoratore non valido/);
  const result = calculateEmployeeSocialContribution({
    taxableContributionBase: 2000,
    employeeRatePercent: 9.19,
    annualContributionCeiling: 10000,
    alreadyContributedBase: 9500
  });
  assert.equal(result.chargeableBase, 500);
  assert.equal(result.employeeContribution, 45.95);
  assert.equal(result.requiresClassificationCheck, true);
});

test("2026 shift premium substitute tax is 15% up to 1500 and requires 2025 income threshold", () => {
  const result = calculate2026SubstituteTax({
    priorYearEmploymentIncome: 40000,
    qualifyingShiftAndPremiums: 1800
  });
  assert.equal(result.shiftAndPremiums.taxableAmount, 1500);
  assert.equal(result.shiftAndPremiums.ordinaryTaxableExcess, 300);
  assert.equal(result.shiftAndPremiums.substituteTax, 225);
  assert.equal(result.renewal.eligible, false);\n  assert.equal(result.shiftAndPremiums.substituteRatePercent, 15);
});

test("2026 substitute relief rejects threshold excess and honors written waiver", () => {
  const result = calculate2026SubstituteTax({
    priorYearEmploymentIncome: 40001,
    qualifyingRenewalIncrease: 1000,
    qualifyingShiftAndPremiums: 900,
    writtenWaiverOfShiftRelief: true
  });
  assert.equal(result.renewal.eligible, false);
  assert.equal(result.shiftAndPremiums.eligible, false);
  assert.equal(result.shiftAndPremiums.ordinaryTaxableExcess, 900);
});

test("rejects incomplete or malformed tax brackets", () => {
  assert.throws(() => calculateProgressiveTax(1000, [{ upperBound: 500, rate: 0.1 }]), /Scaglioni incompleti/);
  assert.throws(() => calculateAnnualTax2026({ taxableIncome: -1 }), /non valido/);
});

test("2026 renewal increase relief applies at the 33000-euro prior-year threshold", () => {
  const result = calculate2026SubstituteTax({
    priorYearEmploymentIncome: 33000,
    qualifyingRenewalIncrease: 1200
  });
  assert.equal(result.renewal.eligible, true);
  assert.equal(result.renewal.substituteRatePercent, 5);
  assert.equal(result.renewal.substituteTax, 60);
});
