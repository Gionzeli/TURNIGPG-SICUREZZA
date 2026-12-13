import test from "node:test";
import assert from "node:assert/strict";
import { calculateInailPremium2026 } from "../../src/payroll/inail-premium-engine-2026.js";

const base = {
  referenceDate: "2026-12-01",
  payrollPeriodId: "2026-12",
  patReference: "PAT-TEST-001",
  tariffManagement: "Gestione verificata da comunicazione PAT",
  tariffItemCode: "0722",
  remunerationSubjectToInail: 1800,
  appliedRatePerThousand: 18,
  rateValidFrom: "2026-01-01",
  rateValidTo: null,
  source: "Comunicazione INAIL tasso applicabile 2026 della PAT",
  rulesVerified: true,
  remunerationBaseReviewed: true,
  rateReviewed: true
};

test("calculates INAIL premium using the reviewed applied PAT rate per thousand", () => {
  const result = calculateInailPremium2026(base);
  assert.equal(result.premiumAmount, 32.4);
  assert.equal(result.status, "calculated-from-reviewed-pat-rate-and-remuneration");
  assert.equal(result.costItem.type, "inail");
  assert.equal(result.costItem.amount, 32.4);
  assert.equal(result.costItem.rulesVerified, true);
});

test("does not infer a rate or remuneration base when missing", () => {
  const missingBase = { ...base };
  delete missingBase.remunerationSubjectToInail;
  assert.throws(() => calculateInailPremium2026(missingBase), /Retribuzione imponibile INAIL/);
  const missingRate = { ...base };
  delete missingRate.appliedRatePerThousand;
  assert.throws(() => calculateInailPremium2026(missingRate), /Tasso INAIL applicato per mille/);
});

test("requires explicit review of the rate, remuneration base and source", () => {
  assert.throws(() => calculateInailPremium2026({
    ...base,
    rateReviewed: false
  }), /verifica di imponibile, tasso e fonte/);
  assert.throws(() => calculateInailPremium2026({
    ...base,
    remunerationBaseReviewed: false
  }), /verifica di imponibile, tasso e fonte/);
  assert.throws(() => calculateInailPremium2026({
    ...base,
    source: ""
  }), /Fonte ufficiale del tasso INAIL/);
});

test("rejects a period that does not match the reference date", () => {
  assert.throws(() => calculateInailPremium2026({
    ...base,
    payrollPeriodId: "2026-11"
  }), /periodo INAIL deve coincidere/);
});

test("rejects rates that are not valid on the reference date", () => {
  assert.throws(() => calculateInailPremium2026({
    ...base,
    rateValidFrom: "2027-01-01"
  }), /Decorrenza del tasso INAIL non valida/);
  assert.throws(() => calculateInailPremium2026({
    ...base,
    rateValidTo: "2026-11-30"
  }), /tasso INAIL risulta scaduto/);
});

test("rejects negative values and implausible per-thousand units", () => {
  assert.throws(() => calculateInailPremium2026({
    ...base,
    appliedRatePerThousand: -1
  }), /valore non negativo/);
  assert.throws(() => calculateInailPremium2026({
    ...base,
    appliedRatePerThousand: 1001
  }), /unità di misura/);
});

test("keeps a zero premium explicit instead of substituting a generic rate", () => {
  const result = calculateInailPremium2026({
    ...base,
    appliedRatePerThousand: 0
  });
  assert.equal(result.premiumAmount, 0);
  assert.equal(result.costItem.amount, 0);
});
