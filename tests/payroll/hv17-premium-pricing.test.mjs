import test from "node:test";
import assert from "node:assert/strict";
import { priceHv17PremiumCandidates } from "../../src/payroll/hv17-premium-pricing.js";

test("prices an explicit hourly percentage as premium increment only", () => {
  const result = priceHv17PremiumCandidates({
    candidates: [{ code: "overtime", percent: 30 }],
    hourlyBaseRate: 10,
    quantities: { overtime: 2 }
  });
  assert.equal(result.items[0].premiumAmount, 6);
  assert.equal(result.totalPremiumAmount, 6);
  assert.equal(result.items[0].status, "priced");
});

test("prices daily rest compensation only with explicit daily rate and event count", () => {
  const result = priceHv17PremiumCandidates({
    candidates: [{ code: "weekly_rest", percentOfDailyPay: 30 }],
    dailyBaseRate: 70,
    quantities: { weekly_rest: 1 }
  });
  assert.equal(result.items[0].premiumAmount, 21);
});

test("prices fixed per-hour Sunday allowance with explicit hours", () => {
  const result = priceHv17PremiumCandidates({
    candidates: [{ code: "sunday", amount: 0.71, unit: "EUR/hour" }],
    quantities: { sunday: 8 }
  });
  assert.equal(result.items[0].premiumAmount, 5.68);
});

test("keeps total null when any required quantity or base rate is missing", () => {
  const result = priceHv17PremiumCandidates({
    candidates: [
      { code: "overtime", percent: 30 },
      { code: "rest", percentOfDailyPay: 30 }
    ],
    hourlyBaseRate: 10,
    quantities: { overtime: 2, rest: 1 }
  });
  assert.equal(result.items[0].status, "priced");
  assert.equal(result.items[1].status, "manual-review");
  assert.equal(result.totalPremiumAmount, null);
  assert.equal(result.totalStatus, "incomplete");
});

test("does not price unresolved contractual candidate", () => {
  const result = priceHv17PremiumCandidates({
    candidates: [{ code: "manual", manualReview: true }],
    hourlyBaseRate: 10,
    quantities: { manual: 2 }
  });
  assert.equal(result.items[0].premiumAmount, null);
  assert.equal(result.totalPremiumAmount, null);
});

test("rejects negative quantity and invalid base rates", () => {
  assert.throws(() => priceHv17PremiumCandidates({
    candidates: [{ code: "overtime", percent: 30 }],
    hourlyBaseRate: 10,
    quantities: { overtime: -1 }
  }), /non valido/);
  assert.throws(() => priceHv17PremiumCandidates({
    candidates: [{ code: "overtime", percent: 30 }],
    hourlyBaseRate: -10,
    quantities: { overtime: 1 }
  }), /non valido/);
});

test("does not silently accept zero base or zero quantity? zero quantities are valid", () => {
  const result = priceHv17PremiumCandidates({
    candidates: [{ code: "overtime", percent: 30 }],
    hourlyBaseRate: 10,
    quantities: { overtime: 0 }
  });
  assert.equal(result.items[0].premiumAmount, 0);
});


test("does not sum multiple priced premium candidates without explicit cumulation confirmation", () => {
  const result = priceHv17PremiumCandidates({
    candidates: [
      { code: "holiday", percent: 35 },
      { code: "overtime_holiday", percent: 40 }
    ],
    hourlyBaseRate: 10,
    quantities: { holiday: 8, overtime_holiday: 8 }
  });
  assert.equal(result.items[0].premiumAmount, 28);
  assert.equal(result.items[1].premiumAmount, 32);
  assert.equal(result.totalPremiumAmount, null);
  assert.equal(result.totalStatus, "requires-cumulation-review");
});

test("allows multiple premium candidates to total only after explicit confirmation", () => {
  const result = priceHv17PremiumCandidates({
    candidates: [
      { code: "holiday", percent: 35 },
      { code: "overtime_holiday", percent: 40 }
    ],
    hourlyBaseRate: 10,
    quantities: { holiday: 8, overtime_holiday: 8 },
    cumulationConfirmed: true
  });
  assert.equal(result.totalPremiumAmount, 60);
  assert.equal(result.totalStatus, "calculated");
});

test("prices GPG daily service allowances per explicit attendance", () => {
  const result = priceHv17PremiumCandidates({
    candidates: [
      { code: "night", amount: 5.61, unit: "EUR/attendance" },
      { code: "risk", amount: 3.12, unit: "EUR/attendance" }
    ],
    quantities: { night: 1, risk: 1 }
  });
  assert.equal(result.items[0].premiumAmount, 5.61);
  assert.equal(result.items[1].premiumAmount, 3.12);
  assert.equal(result.totalPremiumAmount, null);
  assert.equal(result.totalStatus, "requires-cumulation-review");
});
