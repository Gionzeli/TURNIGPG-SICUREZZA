import test from "node:test";
import assert from "node:assert/strict";
import { getHv17GpgEconomicRules } from "../src/core/payroll/hv17-gpg-economic-rules.mjs";

test("loads dated HV17 GPG overtime, Sunday, holiday, night and rest rules", () => {
  const rules = getHv17GpgEconomicRules({ date: "2026-09-01" });
  const byCode = Object.fromEntries(rules.map(rule => [rule.code, rule]));
  assert.equal(byCode.overtime_weekday.amount, 30);
  assert.equal(byCode.overtime_weekly_rest.amount, 35);
  assert.equal(byCode.overtime_holiday.amount, 40);
  assert.equal(byCode.holiday_work.amount, 35);
  assert.equal(byCode.sunday_allowance.amount, 0.71);
  assert.equal(byCode.night_allowance_fixed.amount, 4.18);
  assert.equal(byCode.night_allowance_road.amount, 5.61);
  assert.equal(byCode.risk_allowance_fixed_day.amount, 0.65);
  assert.equal(byCode.risk_allowance_road_day.amount, 3.12);
  assert.equal(byCode.worked_rest_recovery_by_day7.amount, 30);
  assert.equal(byCode.worked_rest_recovery_after_day7.amount, 40);
  assert.ok(rules.every(rule => rule.status === "source_verified"));
});

test("does not apply the 2026 rule set after its stated contract validity", () => {
  assert.equal(getHv17GpgEconomicRules({ date: "2027-01-01" }).length, 0);
});

test("rejects impossible dates", () => {
  assert.throws(() => getHv17GpgEconomicRules({ date: "2026-02-30" }), /date/);
});
