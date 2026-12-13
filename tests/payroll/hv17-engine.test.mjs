import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateHv17HourlyBase,
  getHv17Classification,
  getShiftDurationMinutes,
  parseClockMinutes,
  reconcileHv17PeriodHours,
  suggestHv17SectionForActivity,
  splitHv17SecurityWeekdayOvertimeBands,
  splitHv17ShiftByCivilDateAndNight,
  summarizeHv17PremiumCandidates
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


test("splits weekday daytime GPG overtime at the 48-hour boundary without pricing it", () => {
  const result = splitHv17SecurityWeekdayOvertimeBands({ weeklyHoursBeforeShift: 47.5, overtimeHours: 2 });
  assert.equal(result.hoursUpTo48th, 0.5);
  assert.equal(result.hoursFrom49th, 1.5);
  assert.equal(result.totalOvertimeHours, 2);
  assert.equal(result.premiumsPriced, false);
  assert.equal(result.requiresApplicabilityConfirmation, true);
});

test("assigns all weekday overtime to the from-49th band when 48 hours are already completed", () => {
  const result = splitHv17SecurityWeekdayOvertimeBands({ weeklyHoursBeforeShift: 48, overtimeHours: 3 });
  assert.equal(result.hoursUpTo48th, 0);
  assert.equal(result.hoursFrom49th, 3);
});

test("validates overtime band inputs", () => {
  assert.throws(() => splitHv17SecurityWeekdayOvertimeBands({ weeklyHoursBeforeShift: -1, overtimeHours: 1 }), /Ore settimanali precedenti non valide/);
  assert.throws(() => splitHv17SecurityWeekdayOvertimeBands({ weeklyHoursBeforeShift: 40, overtimeHours: -1 }), /Ore straordinarie non valide/);
});


test("splits a cross-midnight shift into explicit date and night/day bands", () => {
  const result = splitHv17ShiftByCivilDateAndNight({
    startDate: "2026-12-13",
    startTime: "20:00",
    endDate: "2026-12-14",
    endTime: "06:00",
    nightWindowStart: "22:00",
    nightWindowEnd: "06:00",
    dayClassificationByDate: {
      "2026-12-13": { weekday: "sunday", publicHoliday: false, weeklyRest: false },
      "2026-12-14": { weekday: "monday", publicHoliday: false, weeklyRest: false }
    }
  });
  assert.equal(result.totalMinutes, 600);
  assert.deepEqual(result.segments.map(s => [s.date, s.durationMinutes, s.isNight]), [
    ["2026-12-13", 120, false],
    ["2026-12-13", 120, true],
    ["2026-12-14", 360, true]
  ]);
  assert.equal(result.premiumsPriced, false);
});

test("requires explicit calendar classification and rejects invalid or overlong ranges", () => {
  const base = {
    startDate: "2026-12-13", startTime: "22:00",
    endDate: "2026-12-14", endTime: "06:00",
    nightWindowStart: "22:00", nightWindowEnd: "06:00",
    dayClassificationByDate: {}
  };
  assert.throws(() => splitHv17ShiftByCivilDateAndNight(base), /Classificazione calendario mancante/);
  assert.throws(() => splitHv17ShiftByCivilDateAndNight({
    ...base, endDate: "2026-12-15", endTime: "00:00"
  }), /durata massima 24 ore/);
  assert.throws(() => splitHv17ShiftByCivilDateAndNight({
    ...base, startDate: "2026-02-30"
  }), /Data turno non valida/);
});


test("summarizes night, Sunday, holiday and weekly-rest candidates without additive double counting", () => {
  const result = summarizeHv17PremiumCandidates([
    { durationMinutes: 120, isNight: true, classification: { isSunday: true, isPublicHoliday: false, isWeeklyRest: false } },
    { durationMinutes: 60, isNight: true, classification: { isSunday: false, isPublicHoliday: true, isWeeklyRest: true } },
    { durationMinutes: 180, isNight: false, classification: { isSunday: false, isPublicHoliday: false, isWeeklyRest: false } }
  ]);
  assert.equal(result.totalMinutes, 360);
  assert.equal(result.nightMinutes, 180);
  assert.equal(result.sundayMinutes, 120);
  assert.equal(result.publicHolidayMinutes, 60);
  assert.equal(result.weeklyRestMinutes, 60);
  assert.equal(result.nightAndSundayMinutes, 120);
  assert.equal(result.nightAndHolidayMinutes, 60);
  assert.equal(result.nightAndWeeklyRestMinutes, 60);
  assert.equal(result.multipleClassificationMinutes, 180);
  assert.equal(result.overlapBucketsAreNonAdditive, true);
  assert.equal(result.legalCumulationDetermined, false);
  assert.equal(result.status, "requires-cumulation-review");
});

test("requires explicit boolean classification for every premium dimension", () => {
  assert.throws(() => summarizeHv17PremiumCandidates([
    { durationMinutes: 60, isNight: true, classification: { isSunday: false, isPublicHoliday: false } }
  ]), /Classificazione weeklyRest obbligatoria/);
  assert.throws(() => summarizeHv17PremiumCandidates([{ durationMinutes: -1 }]), /Durata segmento non valida/);
});
