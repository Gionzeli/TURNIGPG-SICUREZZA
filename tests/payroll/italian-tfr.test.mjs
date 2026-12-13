import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateItalianTfrAccrual,
  calculateItalianTfrRevaluation,
  reconcileItalianTfrFund
} from "../../src/payroll/italian-tfr.js";

test("calculates annual TFR quota using useful remuneration divided by 13.5", () => {
  const result = calculateItalianTfrAccrual({
    usefulRemuneration: 27000,
    ivsContributionDue: false
  });
  assert.equal(result.grossQuotaBeforeIvs, 2000);
  assert.equal(result.ivsAdjustment, 0);
  assert.equal(result.accruedTfrQuota, 2000);
});

test("applies the 0.50% IVS adjustment only when explicitly due", () => {
  const result = calculateItalianTfrAccrual({
    usefulRemuneration: 27000,
    ivsContributionDue: true,
    ivsContributionBase: 27000
  });
  assert.equal(result.grossQuotaBeforeIvs, 2000);
  assert.equal(result.ivsAdjustment, 135);
  assert.equal(result.accruedTfrQuota, 1865);
});

test("prorates the quota only from explicitly supplied accrued months", () => {
  const result = calculateItalianTfrAccrual({
    usefulRemuneration: 27000,
    monthsAccrued: 6,
    ivsContributionDue: false
  });
  assert.equal(result.accruedTfrQuota, 1000);
});

test("requires explicit IVS applicability and base", () => {
  assert.throws(() => calculateItalianTfrAccrual({ usefulRemuneration: 27000 }), /Confermare/);
  assert.throws(() => calculateItalianTfrAccrual({
    usefulRemuneration: 27000,
    ivsContributionDue: true
  }), /obbligatorio/);
});

test("revalues only the opening fund and withholds substitute tax from revaluation", () => {
  const result = calculateItalianTfrRevaluation({
    openingFund: 10000,
    revaluationCoefficientPercent: 2,
    substituteTaxRatePercent: 17
  });
  assert.equal(result.grossRevaluation, 200);
  assert.equal(result.substituteTax, 34);
  assert.equal(result.netRevaluation, 166);
  assert.equal(result.closingFundBeforeNewAccrual, 10166);
});

test("reconciles fund balance with explicit advances and transfers", () => {
  const result = reconcileItalianTfrFund({
    openingFund: 10000,
    accruedQuota: 1800,
    netRevaluation: 166,
    advancesPaid: 500,
    transfersOut: 1000
  });
  assert.equal(result.closingFund, 10466);
  assert.equal(result.finalTfrTaxCalculated, false);
});

test("rejects deductions exceeding available TFR fund", () => {
  assert.throws(() => reconcileItalianTfrFund({
    openingFund: 100,
    accruedQuota: 0,
    netRevaluation: 0,
    advancesPaid: 200
  }), /superiori/);
});
