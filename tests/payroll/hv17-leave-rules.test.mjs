import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateLeaveBalance,
  getHv17LeaveEntitlements,
  getHv17SicknessTreatment
} from "../../src/payroll/hv17-leave-rules.js";

test("GPG 5+1 keeps ferie, conguaglio/ROL and ex-festività in separate buckets", () => {
  const rules = getHv17LeaveEntitlements({ section: "private-security", scheduleType: "5+1" });
  assert.equal(rules.vacationDays, 25);
  assert.equal(rules.rolDays, 7);
  assert.equal(rules.exHolidayDays, 6);
  assert.equal(rules.fourthNovemberDays, 1);
});

test("GPG 6+1+1 marks ROL and ex-festività as absorbed, not extra balances", () => {
  const rules = getHv17LeaveEntitlements({ section: "private-security", scheduleType: "6+1+1" });
  assert.equal(rules.vacationDays, 23);
  assert.equal(rules.rolDays, 0);
  assert.equal(rules.exHolidayDays, 0);
  assert.ok(rules.absorbed.includes("ROL/conguaglio"));
});

test("GPG administrative 5+2 has 22 vacation days and 3 ROL days", () => {
  const rules = getHv17LeaveEntitlements({ section: "private-security", scheduleType: "administrative" });
  assert.equal(rules.vacationDays, 22);
  assert.equal(rules.rolDays, 3);
});

test("GPG technical 40-hour pattern is not guessed without its distribution", () => {
  const rules = getHv17LeaveEntitlements({ section: "private-security", scheduleType: "weekly40" });
  assert.equal(rules.requiresManualConfiguration, true);
  assert.equal(rules.vacationDays, null);
});

test("security services vacation changes with five/six-day weekly distribution", () => {
  const five = getHv17LeaveEntitlements({ section: "security-services", scheduleType: "weekly40", workdaysPerWeek: 5 });
  const six = getHv17LeaveEntitlements({ section: "security-services", scheduleType: "weekly40", workdaysPerWeek: 6 });
  assert.equal(five.vacationDays, 22);
  assert.equal(six.vacationDays, 26);
  assert.equal(five.exHolidayDays, 5);
});

test("leave balance uses explicit payroll accrual and does not invent monthly accrual", () => {
  const result = calculateLeaveBalance({ opening: 12, accrued: 8.5, used: 6 });
  assert.equal(result.balance, 14.5);
  assert.equal(calculateLeaveBalance({ opening: 0, accrued: 0, used: 2 }).negativeBalance, true);
});

test("sickness summary distinguishes initial three days, integration through day 180 and comporto", () => {
  assert.equal(getHv17SicknessTreatment({ dayNumber: 1, episodeType: "single-episode" }).employerIntegrationTargetPercent, 100);
  assert.equal(getHv17SicknessTreatment({ dayNumber: 4, episodeType: "multiple-episodes" }).employerIntegrationTargetPercent, 100);
  assert.equal(getHv17SicknessTreatment({ dayNumber: 180, episodeType: "single-episode" }).withinComporto, true);
  assert.equal(getHv17SicknessTreatment({ dayNumber: 181, episodeType: "single-episode" }).treatment, "manual-review");
  assert.equal(getHv17SicknessTreatment({ dayNumber: 181, episodeType: "single-episode" }).comportoLimitCalendarYearDays, 300);
  assert.equal(getHv17SicknessTreatment({ dayNumber: 181, episodeType: "multiple-episodes" }).comportoLimitCalendarYearDays, 240);
});

test("rejects inferred section, invalid schedule and invalid leave inputs", () => {
  assert.throws(() => getHv17LeaveEntitlements({ scheduleType: "5+1" }), /Sezione HV17 non valida/);
  assert.throws(() => getHv17LeaveEntitlements({ section: "security-services", scheduleType: "5+1" }), /Schema orario non coerente/);
  assert.throws(() => calculateLeaveBalance({ opening: -1 }), /non negativo/);
  assert.throws(() => getHv17SicknessTreatment({ dayNumber: 0, episodeType: "single-episode" }), /non valido/);
});

test("GPG technical 40-hour schedule exposes separate 6-day ROL and 6 ex-holiday allowance", () => {
  const rules = getHv17LeaveEntitlements({ section: "private-security", scheduleType: "weekly40" });
  assert.equal(rules.vacationDays, null);
  assert.equal(rules.rolDays, 6);
  assert.equal(rules.exHolidayDays, 6);
  assert.equal(rules.fourthNovemberDays, 1);
  assert.equal(rules.requiresManualConfiguration, true);
});
