import test from "node:test";
import assert from "node:assert/strict";
import { buildTfrEmployerCostItems2026 } from "../../src/payroll/tfr-employer-cost-adapter-2026.js";

const accrualResult = {
  method: "retribuzione_utile_diviso_13_5_meno_IVS_0_50_se_dovuto",
  accruedTfrQuota: 100,
  requiresUsefulRemunerationReview: true
};

const revaluationResult = {
  netRevaluation: 8,
  coefficientSourceRequired: true
};

test("converts a reviewed TFR accrual into a cost-ledger row", () => {
  const result = buildTfrEmployerCostItems2026({
    accrualResult,
    accrualReviewed: true,
    accrualSource: "Retribuzione utile verificata su CCNL e cedolino"
  });
  assert.equal(result.status, "reviewed-tfr-cost-items");
  assert.deepEqual(result.items[0], {
    code: "TFR_ACCRUAL",
    type: "tfr_accrual",
    label: "Quota TFR maturata nel periodo",
    amount: 100,
    source: "Retribuzione utile verificata su CCNL e cedolino",
    rulesVerified: true
  });
});

test("adds net TFR revaluation separately from current-year accrual", () => {
  const result = buildTfrEmployerCostItems2026({
    accrualResult,
    accrualReviewed: true,
    accrualSource: "Retribuzione utile verificata",
    revaluationResult,
    revaluationReviewed: true,
    revaluationSource: "Coefficiente ISTAT ufficiale del periodo"
  });
  assert.equal(result.items.length, 2);
  assert.equal(result.items[1].type, "tfr_revaluation");
  assert.equal(result.items[1].amount, 8);
});

test("requires explicit review of useful remuneration and source", () => {
  assert.throws(() => buildTfrEmployerCostItems2026({
    accrualResult,
    accrualReviewed: false,
    accrualSource: "Fonte"
  }), /verifica della retribuzione utile/);
  assert.throws(() => buildTfrEmployerCostItems2026({
    accrualResult,
    accrualReviewed: true,
    accrualSource: ""
  }), /Fonte della quota TFR/);
});

test("requires confirmation and source for TFR revaluation", () => {
  assert.throws(() => buildTfrEmployerCostItems2026({
    accrualResult,
    accrualReviewed: true,
    accrualSource: "Fonte",
    revaluationResult,
    revaluationReviewed: false,
    revaluationSource: "Fonte"
  }), /verifica del coefficiente/);
  assert.throws(() => buildTfrEmployerCostItems2026({
    accrualResult,
    accrualReviewed: true,
    accrualSource: "Fonte",
    revaluationResult,
    revaluationReviewed: true,
    revaluationSource: ""
  }), /Fonte del coefficiente/);
});

test("rejects unrecognized or invalid TFR calculator outputs", () => {
  assert.throws(() => buildTfrEmployerCostItems2026({
    accrualResult: {},
    accrualReviewed: true,
    accrualSource: "Fonte"
  }), /non riconosciuto/);
  assert.throws(() => buildTfrEmployerCostItems2026({
    accrualResult: { ...accrualResult, accruedTfrQuota: -1 },
    accrualReviewed: true,
    accrualSource: "Fonte"
  }), /non negativo/);
});
