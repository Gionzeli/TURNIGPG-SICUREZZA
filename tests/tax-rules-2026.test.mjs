import test from "node:test";
import assert from "node:assert/strict";
import {
  calculate2026ContractRenewalIncreaseTax,
  calculate2026ShiftPremiumSubstituteTax,
  calculateIrpefGrossAnnual,
  calculateMunicipalSurchargeAnnual,
  calculatePugliaRegionalSurchargeAnnual
} from "../src/core/payroll/tax-rules-2026.mjs";

test("2026 IRPEF uses 23%, 33%, 43% marginal brackets", () => {
  const result = calculateIrpefGrossAnnual(50000);
  assert.equal(result.tax, 13700);
  assert.deepEqual(result.breakdown.map(x => x.rate), [0.23, 0.33]);
});

test("2026 Puglia regional surcharge uses its four progressive rates", () => {
  const result = calculatePugliaRegionalSurchargeAnnual(30000);
  assert.equal(result.tax, 541);
  assert.deepEqual(result.breakdown.map(x => x.rate), [0.0133, 0.0213, 0.0323]);
});

test("2026 shift premium tax is capped at 1500 euro and 15 percent", () => {
  const result = calculate2026ShiftPremiumSubstituteTax({
    qualifyingAmount: 1800, priorYearEmploymentIncome: 30000,
    privateSectorEmployee: true
  });
  assert.equal(result.eligible, true);
  assert.equal(result.taxableAmount, 1500);
  assert.equal(result.tax, 225);
});

test("shift premium tax is blocked when prior-year income exceeds 40000 or written waiver exists", () => {
  assert.equal(calculate2026ShiftPremiumSubstituteTax({
    qualifyingAmount: 100, priorYearEmploymentIncome: 40001,
    privateSectorEmployee: true
  }).eligible, false);
  assert.equal(calculate2026ShiftPremiumSubstituteTax({
    qualifyingAmount: 100, priorYearEmploymentIncome: 30000,
    privateSectorEmployee: true, writtenWaiver: true
  }).eligible, false);
});

test("2026 contract renewal increase tax requires qualifying date and income threshold", () => {
  const result = calculate2026ContractRenewalIncreaseTax({
    qualifyingIncrease: 600, priorYearEmploymentIncome: 30000,
    privateSectorEmployee: true, renewalSignedDate: "2025-06-01"
  });
  assert.equal(result.eligible, true);
  assert.equal(result.tax, 30);
  assert.equal(calculate2026ContractRenewalIncreaseTax({
    qualifyingIncrease: 600, priorYearEmploymentIncome: 34000,
    privateSectorEmployee: true, renewalSignedDate: "2025-06-01"
  }).eligible, false);
});

test("annual tax functions reject invalid input", () => {
  assert.throws(() => calculateIrpefGrossAnnual(-1), /non-negative/);
});

test("municipal surcharge requires official municipality-specific 2026 profile", () => {
  const profile = {
    status: "source_verified", taxYear: 2026, municipality: "Comune di prova",
    exemptionThresholdCents: 800000, source: "Delibera comunale ufficiale",
    brackets: [{ upToCents: null, rate: 0.008 }]
  };
  assert.equal(calculateMunicipalSurchargeAnnual(8000, profile).tax, 0);
  assert.equal(calculateMunicipalSurchargeAnnual(10000, profile).tax, 80);
  assert.equal(calculateMunicipalSurchargeAnnual(10000, null).status, "incomplete");
});
