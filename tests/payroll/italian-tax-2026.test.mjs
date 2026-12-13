import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateAnnualTax2026,
  calculateEmployeeSocialContribution,
  calculateProgressiveTax,
  calculate2026SubstituteTax,
  PUGLIA_REGIONAL_TAX_2026,
  calculateMunicipalAddizionale,
  IRPEF_BRACKETS_2026
} from "../../src/payroll/italian-tax-2026.js";

test("2026 IRPEF uses 23%, 33%, 43% marginal brackets", () => {
  assert.equal(calculateProgressiveTax(28000, IRPEF_BRACKETS_2026), 6440);
  assert.equal(calculateProgressiveTax(50000, IRPEF_BRACKETS_2026), 13700);
  assert.equal(calculateProgressiveTax(60000, IRPEF_BRACKETS_2026), 18000);
});

test("Puglia 2026 regional addizionale uses the updated four brackets", () => {
  assert.equal(calculateProgressiveTax(15000, PUGLIA_REGIONAL_TAX_2026), 199.5);
  assert.equal(calculateProgressiveTax(30000, PUGLIA_REGIONAL_TAX_2026), 536.5);
  assert.equal(calculateProgressiveTax(60000, PUGLIA_REGIONAL_TAX_2026), 1691.5);
});

test("annual tax leaves municipality and tax credits unresolved unless configured", () => {
  const result = calculateAnnualTax2026({
    taxableIncome: 30000,
    regionalBrackets: PUGLIA_REGIONAL_TAX_2026
  });
  assert.equal(result.irpefGrossBeforeDeductions, 7100);
  assert.equal(result.regionalAddizionale, 536.5);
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
  assert.equal(result.renewal.eligible, false);
  assert.equal(result.shiftAndPremiums.substituteRatePercent, 15);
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

test("municipal addizionale supports explicit cliff exemption and excess-only modes", () => {
  const exempt = calculateMunicipalAddizionale({
    taxableIncome: 10000,
    ratePercent: 0.75,
    exemptionThreshold: 10000,
    exemptionMode: "full-base-if-exceeded"
  });
  const cliff = calculateMunicipalAddizionale({
    taxableIncome: 10001,
    ratePercent: 0.75,
    exemptionThreshold: 10000,
    exemptionMode: "full-base-if-exceeded"
  });
  const excess = calculateMunicipalAddizionale({
    taxableIncome: 10001,
    ratePercent: 0.75,
    exemptionThreshold: 10000,
    exemptionMode: "excess-only"
  });
  assert.equal(exempt.municipalAddizionale, 0);
  assert.equal(cliff.municipalAddizionale, 75.01);
  assert.equal(excess.municipalAddizionale, 0.01);
});

test("municipal addizionale requires explicit valid exemption mode", () => {
  assert.throws(() => calculateMunicipalAddizionale({
    taxableIncome: 20000,
    ratePercent: 0.75,
    exemptionMode: "guess"
  }), /Modalità di esenzione/);
});
