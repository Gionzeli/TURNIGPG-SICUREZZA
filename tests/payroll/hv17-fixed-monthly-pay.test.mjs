import test from "node:test";
import assert from "node:assert/strict";
import { calculateHv17FixedMonthlyPay } from "../../src/payroll/hv17-fixed-monthly-pay.js";

const baseProfile = {
  section: "private-security",
  level: "4",
  employmentType: "full-time",
  partTimeRatio: 1,
  effectiveDate: "2026-12-01",
  seniorityStartDate: "2017-05-10",
  edrStatus: "unknown"
};

test("calculates GPG minimum and three completed seniority steps at full time", () => {
  const result = calculateHv17FixedMonthlyPay({ profile: baseProfile, asOfDate: "2026-12-13" });
  assert.equal(result.monthlyMinimum, 1528.88);
  assert.equal(result.seniorityPeriods, 3);
  assert.equal(result.applicableSenioritySteps, 3);
  assert.equal(result.seniorityTotal, 63.39);
  assert.equal(result.fixedMonthlyGross, 1592.27);
  assert.equal(result.annualFixedGross, 22291.78);
  assert.equal(result.netPayCalculated, false);
});

test("prorates minimum and seniority for part time without changing step count", () => {
  const result = calculateHv17FixedMonthlyPay({
    profile: { ...baseProfile, employmentType: "part-time", partTimeRatio: 0.5 },
    asOfDate: "2026-12-13"
  });
  assert.equal(result.monthlyMinimum, 764.44);
  assert.equal(result.seniorityTotal, 31.7);
});

test("caps seniority at six steps", () => {
  const result = calculateHv17FixedMonthlyPay({
    profile: { ...baseProfile, seniorityStartDate: "1990-01-01" },
    asOfDate: "2026-12-13"
  });
  assert.equal(result.seniorityPeriods, 12);
  assert.equal(result.applicableSenioritySteps, 6);
  assert.equal(result.seniorityTotal, 126.78);
});

test("compares reader base and seniority separately", () => {
  const result = calculateHv17FixedMonthlyPay({
    profile: { ...baseProfile, readerValues: { paga_base: 1528.88, scatti: 63.39 } },
    asOfDate: "2026-12-13"
  });
  assert.equal(result.comparisons.pagaBase.status, "match");
  assert.equal(result.comparisons.scatti.status, "match");
});

test("includes fiduciary EDR only when explicitly marked not funded", () => {
  const profile = {
    ...baseProfile,
    section: "security-services",
    level: "C",
    seniorityStartDate: "2026-01-01",
    edrStatus: "not-funded"
  };
  const result = calculateHv17FixedMonthlyPay({ profile, asOfDate: "2026-12-13" });
  assert.equal(result.monthlyMinimum, 1556.29);
  assert.equal(result.edrAmount, 30);
  assert.equal(result.fixedMonthlyGross, 1586.29);
});

test("does not guess EDR when fund status is unknown", () => {
  const result = calculateHv17FixedMonthlyPay({
    profile: { ...baseProfile, section: "security-services", level: "C" },
    asOfDate: "2026-12-13"
  });
  assert.equal(result.edrAmount, null);
  assert.equal(result.fixedMonthlyGross, null);
  assert.equal(result.edrStatus, "manual-review");
});

test("rejects calculations before contractual effective date", () => {
  assert.throws(() => calculateHv17FixedMonthlyPay({
    profile: baseProfile, asOfDate: "2026-11-30"
  }), /successiva/);
});

test("flags base and seniority differences instead of declaring underpayment", () => {
  const result = calculateHv17FixedMonthlyPay({
    profile: { ...baseProfile, readerValues: { paga_base: 1468.88, scatti: 84.52 } },
    asOfDate: "2026-12-13"
  });
  assert.equal(result.comparisons.pagaBase.status, "difference-review");
  assert.equal(result.comparisons.scatti.status, "difference-review");
});
