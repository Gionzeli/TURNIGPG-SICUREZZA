import test from "node:test";
import assert from "node:assert/strict";
import {
  PAYROLL_RULES,
  calculateMealVouchers,
  findApplicableRules,
  validateRule
} from "../src/core/payroll/rule-catalog.mjs";

test("GPG receives one meal voucher per unique service date", () => {
  const result = calculateMealVouchers({
    section: "gpg",
    serviceDates: ["2026-09-18", "2026-09-18", "2026-09-19", "2026-09-26"]
  });
  assert.deepEqual(result.dates, ["2026-09-18", "2026-09-19", "2026-09-26"]);
  assert.equal(result.count, 3);
  assert.equal(result.unitAmount, 5.29);
  assert.equal(result.total, 15.87);
});

test("security and portierato never receive GPG meal voucher", () => {
  for (const section of ["security", "portierato"]) {
    assert.deepEqual(calculateMealVouchers({ section, serviceDates: ["2026-09-18"] }), {
      count: 0, unitAmount: 0, total: 0, dates: []
    });
  }
});

test("pending overtime rules are not returned as applicable", () => {
  assert.deepEqual(findApplicableRules({
    section: "gpg", date: "2026-09-18", code: "overtime"
  }), []);
});

test("rule catalog contains only valid rule records", () => {
  for (const rule of PAYROLL_RULES) assert.deepEqual(validateRule(rule), []);
});

test("invalid dates are rejected", () => {
  assert.throws(() => findApplicableRules({ section: "gpg", date: "2026-02-30" }), /real ISO date/);
});
