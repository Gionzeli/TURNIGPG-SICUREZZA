import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateHv17HourlyBase,
  getHv17Classification,
  getShiftDurationMinutes,
  parseClockMinutes,
  reconcileHv17PeriodHours,
  suggestHv17SectionForActivity
} from "../../src/payroll/hv17-engine.js";

test("parses times and handles overnight shifts", () => {
  assert.equal(parseClockMinutes("06:00"), 360);
  assert.equal(getShiftDurationMinutes("22:00", "06:00"), 480);
  assert.throws(() => parseClockMinutes("24:00"), /Orario non valido/);
});

test("reconciles 6h and 12h days against 7h15 without counting all 12h as overtime", () => {
  const result = reconcileHv17PeriodHours({
    dailyOrdinaryMinutes: 435,
    days: [
      { date: "2026-12-01", kind: "ordinary", workedMinutes: 360 },
      { date: "2026-12-02", kind: "ordinary", workedMinutes: 720 }
    ]
  });
  assert.equal(result.ordinaryDeficitMinutes, 75);
  assert.equal(result.ordinarySurplusMinutes, 285);
  assert.equal(result.deficitOffsetMinutes, 75);
  assert.equal(result.netOrdinaryOvertimeMinutes, 210);
  assert.equal(result.residualDeficitMinutes, 0);
});

test("does not use weekly-rest work to offset ordinary deficits or inflate ordinary overtime", () => {
  const result = reconcileHv17PeriodHours({
    dailyOrdinaryMinutes: 435,
    days: [
      { date: "2026-12-01", kind: "ordinary", workedMinutes: 360 },
      { date: "2026-12-02", kind: "ordinary", workedMinutes: 720 },
      { date: "2026-12-03", kind: "rest", workedMinutes: 480 }
    ]
  });
  assert.equal(result.netOrdinaryOvertimeMinutes, 210);
  assert.equal(result.restWorkedMinutes, 480);
  assert.equal(result.ordinaryWorkedMinutes, 1080);
});

test("keeps public-holiday work separate", () => {
  const result = reconcileHv17PeriodHours({
    dailyOrdinaryMinutes: 435,
    days: [
      { date: "2026-12-08", kind: "holiday", workedMinutes: 480, isSunday: true },
      { date: "2026-12-09", kind: "ordinary", workedMinutes: 360 }
    ]
  });
  assert.equal(result.holidayWorkedMinutes, 480);
  assert.equal(result.netOrdinaryOvertimeMinutes, 0);
  assert.equal(result.residualDeficitMinutes, 75);
});

test("paid leave credits are included only when explicitly supplied", () => {
  const result = reconcileHv17PeriodHours({
    dailyOrdinaryMinutes: 435,
    days: [
      { date: "2026-12-01", kind: "leave", workedMinutes: 0, creditedMinutes: 435 },
      { date: "2026-12-02", kind: "ordinary", workedMinutes: 360 }
    ]
  });
  assert.equal(result.leaveCreditedMinutes, 435);
  assert.equal(result.residualDeficitMinutes, 75);
});

test("requires explicit HV17 section; does not infer a pay section from job label", () => {
  assert.equal(getHv17Classification({ section: "private-security", role: "GPG" }).section, "private-security");
  assert.equal(getHv17Classification({ section: "security-services", role: "portierato" }).section, "security-services");
  assert.throws(() => getHv17Classification({ role: "portierato" }), /Sezione HV17 non valida/);
});

test("hourly base uses the contractual divisor supplied by the ruleset", () => {
  assert.equal(calculateHv17HourlyBase(1528.88, 173), 8.84);
  assert.throws(() => calculateHv17HourlyBase(1500, 0), /Divisore orario non valido/);
});

test("suggests the security-services section for portierato only when GPG decree and special security needs are both absent", () => {
  const result = suggestHv17SectionForActivity({
    activity: "portierato",
    requiresGpgDecree: false,
    specialSecurityNeeds: false
  });
  assert.equal(result.suggestedSection, "security-services");
  assert.equal(result.status, "candidate-requires-contract-confirmation");
});

test("suggests private-security only as a candidate when a GPG decree is required", () => {
  const result = suggestHv17SectionForActivity({
    activity: "portierato",
    requiresGpgDecree: true,
    specialSecurityNeeds: true
  });
  assert.equal(result.suggestedSection, "private-security");
  assert.equal(result.status, "candidate-requires-contract-confirmation");
});

test("does not classify portierato when the GPG/special-security facts are missing or inconsistent", () => {
  const missing = suggestHv17SectionForActivity({ activity: "portierato" });
  const inconsistent = suggestHv17SectionForActivity({
    activity: "portierato",
    requiresGpgDecree: false,
    specialSecurityNeeds: true
  });
  assert.equal(missing.suggestedSection, null);
  assert.equal(missing.status, "manual-review");
  assert.equal(inconsistent.suggestedSection, null);
  assert.equal(inconsistent.status, "manual-review");
});

test("does not treat an unrecognized activity as portierato or GPG by guess", () => {
  const result = suggestHv17SectionForActivity({
    activity: "generico",
    requiresGpgDecree: false,
    specialSecurityNeeds: false
  });
  assert.equal(result.suggestedSection, null);
  assert.equal(result.status, "manual-review");
});
