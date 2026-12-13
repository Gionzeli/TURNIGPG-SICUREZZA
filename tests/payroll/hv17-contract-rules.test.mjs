import test from "node:test";
import assert from "node:assert/strict";
import { getHv17Rules, resolveHv17PremiumCandidates } from "../../src/payroll/hv17-contract-rules.js";

test("HV17 vigilanza private and security-services have separate dated pay tables", () => {
  const gpg = getHv17Rules("private-security");
  const services = getHv17Rules("security-services");
  assert.equal(gpg.monthlyMinimums["4"], 1528.88);
  assert.equal(services.monthlyMinimums.D, 1300.00);
  assert.equal(services.monthlyMinimums.E, 1207.14);
  assert.equal(gpg.premiums.overtimeWeeklyRest.percent, 35);
  assert.equal(gpg.premiums.overtimeWeeklyRest.applicabilityVerified, true);
  assert.equal(gpg.premiums.ordinaryOvertimeWeekday.percent, 30);
  assert.equal(gpg.premiums.overtimePublicHoliday.percent, 40);
  assert.equal(gpg.premiums.publicHolidayWork.reportedReference.percent, 35);
  assert.equal(gpg.premiums.publicHolidayWork.applicabilityVerified, false);
  assert.equal(gpg.premiums.weeklyRestCompensation.applicabilityVerified, true);
  assert.equal(gpg.premiums.nightAttendanceAllowance.applicabilityVerified, true);
  assert.equal(gpg.premiums.riskAttendanceAllowance.applicabilityVerified, true);
  assert.equal(gpg.premiums.sundayHourlyAllowance.applicabilityVerified, true);
  assert.equal(services.premiums.overtime.weekdayNighttime.percent, 35);
});

test("HV17 December 2026 pay snapshot is valid only within its effective period", () => {
  assert.equal(getHv17Rules("private-security", "2026-12-01").monthlyMinimums["4"], 1528.88);
  assert.equal(getHv17Rules("security-services", "2026-12-31").monthlyMinimums.D, 1300);
  assert.throws(() => getHv17Rules("private-security", "2026-11-30"), /non applicabile alla data/);
  assert.throws(() => getHv17Rules("private-security", "2027-01-01"), /non applicabile alla data/);
  assert.throws(() => getHv17Rules("private-security", "invalid-date"), /non applicabile alla data/);
});

test("premium candidates reject dates outside the verified HV17 snapshot", () => {
  assert.throws(() => resolveHv17PremiumCandidates({
    section: "private-security",
    referenceDate: "2027-01-01",
    isOvertime: true
  }), /non applicabile alla data/);
});

test("GPG weekly-rest recovery compensation is separate from the 35% overtime premium", () => {
  const result = resolveHv17PremiumCandidates({
    section: "private-security",
    isWeeklyRest: true,
    isOvertime: true,
    weeklyRestRecoveryConfirmed: true,
    consecutiveWorkDaysBeforeRecovery: 5
  });
  assert.deepEqual(result.candidates.map(item => item.code), [
    "weekly_rest_compensation",
    "overtime_weekly_rest"
  ]);
  assert.equal(result.candidates[0].percentOfDailyPay, 30);
  assert.equal(result.candidates[1].manualReview, false);
  assert.equal(result.candidates[1].percent, 35);
  assert.equal(result.premiumsSummed, false);
});

test("GPG weekly-rest compensation rises to 40% when recovery is after seven days", () => {
  const result = resolveHv17PremiumCandidates({
    section: "private-security",
    isWeeklyRest: true,
    consecutiveWorkDaysBeforeRecovery: 8
  });
  assert.equal(result.candidates[0].percentOfDailyPay, 40);
});

test("security-services weekly-rest compensation is 10% or 15%, not GPG 35%", () => {
  const within = resolveHv17PremiumCandidates({
    section: "security-services",
    isWeeklyRest: true,
    consecutiveWorkDaysBeforeRecovery: 4
  });
  const late = resolveHv17PremiumCandidates({
    section: "security-services",
    isWeeklyRest: true,
    consecutiveWorkDaysBeforeRecovery: 9
  });
  assert.equal(within.candidates[0].percentOfDailyPay, 10);
  assert.equal(late.candidates[0].percentOfDailyPay, 15);
  assert.equal(within.candidates.some(item => item.percent === 35), false);
});

test("security-services festive day/night and overtime premiums are separately identified", () => {
  const day = resolveHv17PremiumCandidates({ section: "security-services", isPublicHoliday: true });
  const night = resolveHv17PremiumCandidates({ section: "security-services", isPublicHoliday: true, isNight: true });
  assert.equal(day.candidates[0].percent, 40);
  assert.equal(night.candidates[0].percent, 50);
  assert.equal(day.candidates[0].manualReview, false);
  assert.equal(night.candidates[0].manualReview, false);
  const dayOvertime = resolveHv17PremiumCandidates({ section: "security-services", isPublicHoliday: true, isOvertime: true });
  const nightOvertime = resolveHv17PremiumCandidates({ section: "security-services", isPublicHoliday: true, isOvertime: true, isNight: true });
  assert.equal(dayOvertime.candidates[1].code, "overtime_holiday");
  assert.equal(dayOvertime.candidates[1].percent, 50);
  assert.equal(nightOvertime.candidates[1].percent, 60);
  assert.equal(dayOvertime.premiumsSummed, false);
});

test("security-services weekday overtime is 25/30 daytime and 35 nighttime", () => {
  const first = resolveHv17PremiumCandidates({ section: "security-services", isOvertime: true, weeklyHoursBeforeShift: 47 });
  const after = resolveHv17PremiumCandidates({ section: "security-services", isOvertime: true, weeklyHoursBeforeShift: 48 });
  const night = resolveHv17PremiumCandidates({ section: "security-services", isOvertime: true, isNight: true });
  assert.equal(first.candidates[0].percent, 25);
  assert.equal(after.candidates[0].percent, 30);
  assert.equal(night.candidates[0].percent, 35);
});

test("does not automatically stack Sunday and public holiday premiums", () => {
  const result = resolveHv17PremiumCandidates({
    section: "private-security",
    isSunday: true,
    isPublicHoliday: true,
    isOvertime: true
  });
  assert.equal(result.candidates.some(item => item.code === "sunday_hourly_allowance"), false);
  assert.equal(result.premiumsSummed, false);
});

test("GPG night attendance allowance requires the declared service type", () => {
  const road = resolveHv17PremiumCandidates({
    section: "private-security",
    isNight: true,
    nightAttendanceType: "road-or-transport-escort"
  });
  const fixed = resolveHv17PremiumCandidates({
    section: "private-security",
    isNight: true,
    nightAttendanceType: "fixed-post-or-control-room"
  });
  assert.equal(road.candidates[0].code, "night_attendance_allowance");
  assert.equal(road.candidates[0].manualReview, false);
  assert.equal(road.candidates[0].amount, 5.61);
  assert.equal(fixed.candidates[0].manualReview, false);
  assert.equal(fixed.candidates[0].amount, 4.18);
});

test("GPG night attendance allowance is held for review when the service type is unknown", () => {
  const result = resolveHv17PremiumCandidates({
    section: "private-security",
    isNight: true
  });
  assert.equal(result.candidates[0].code, "night_attendance_allowance");
  assert.equal(result.candidates[0].manualReview, true);
  assert.equal(result.requiresManualCumulationCheck, true);
});

test("GPG daytime shifts do not receive the night attendance allowance", () => {
  const result = resolveHv17PremiumCandidates({
    section: "private-security",
    isNight: false,
    nightAttendanceType: "road-or-transport-escort"
  });
  assert.equal(result.candidates.some(item => item.code === "night_attendance_allowance"), false);
});

test("GPG daily risk allowance requires an explicit service type but does not apply unverified historical amounts", () => {
  const road = resolveHv17PremiumCandidates({
    section: "private-security",
    isRiskService: true,
    riskAttendanceType: "road-transport-escort-or-antirapina"
  });
  const fixed = resolveHv17PremiumCandidates({
    section: "private-security",
    isRiskService: true,
    riskAttendanceType: "fixed-post-or-control-room"
  });
  assert.equal(road.candidates[0].code, "risk_attendance_allowance");
  assert.equal(road.candidates[0].manualReview, false);
  assert.equal(road.candidates[0].amount, 3.12);
  assert.equal(fixed.candidates[0].manualReview, false);
  assert.equal(fixed.candidates[0].amount, 0.65);
});

test("GPG daily risk allowance stays in manual review if the service type is unknown", () => {
  const result = resolveHv17PremiumCandidates({
    section: "private-security",
    isRiskService: true
  });
  assert.equal(result.candidates[0].code, "risk_attendance_allowance");
  assert.equal(result.candidates[0].manualReview, true);
  assert.equal(result.requiresManualCumulationCheck, true);
});

test("risk and night daily allowances are not automatically summed", () => {
  const result = resolveHv17PremiumCandidates({
    section: "private-security",
    isNight: true,
    nightAttendanceType: "fixed-post-or-control-room",
    isRiskService: true,
    riskAttendanceType: "fixed-post-or-control-room"
  });
  assert.deepEqual(result.candidates.map(item => item.code), [
    "night_attendance_allowance",
    "risk_attendance_allowance"
  ]);
  assert.equal(result.premiumsSummed, false);
  assert.equal(result.requiresManualCumulationCheck, true);
});


test("weekly-rest recovery premium stays unresolved when recovery timing is missing or invalid", () => {
  for (const section of ["private-security", "security-services"]) {
    for (const consecutiveWorkDaysBeforeRecovery of [undefined, null, "", 1.5, -1]) {
      const result = resolveHv17PremiumCandidates({
        section,
        isWeeklyRest: true,
        consecutiveWorkDaysBeforeRecovery
      });
      assert.equal(result.candidates[0].code, "weekly_rest_compensation");
      assert.equal(result.candidates[0].manualReview, true);
      assert.equal(result.candidates[0].percentOfDailyPay, undefined);
      assert.equal(result.requiresManualCumulationCheck, true);
    }
  }
});

test("weekly-rest recovery premium uses the within-seven-days band only for an explicit integer day count", () => {
  const within = resolveHv17PremiumCandidates({
    section: "private-security",
    isWeeklyRest: true,
    consecutiveWorkDaysBeforeRecovery: 0
  });
  const after = resolveHv17PremiumCandidates({
    section: "private-security",
    isWeeklyRest: true,
    consecutiveWorkDaysBeforeRecovery: 8
  });
  assert.equal(within.candidates[0].percentOfDailyPay, 30);
  assert.equal(after.candidates[0].percentOfDailyPay, 40);
});


test("fractional recovery timing above seven days is not rounded into a premium band", () => {
  for (const section of ["private-security", "security-services"]) {
    const result = resolveHv17PremiumCandidates({
      section,
      isWeeklyRest: true,
      consecutiveWorkDaysBeforeRecovery: 7.5
    });
    assert.equal(result.candidates[0].manualReview, true);
    assert.equal(result.candidates[0].percentOfDailyPay, undefined);
  }
});

test("security-services daytime overtime requires a valid prior weekly-hours total", () => {
  for (const weeklyHoursBeforeShift of [undefined, null, "", -1, "unknown", Infinity]) {
    const result = resolveHv17PremiumCandidates({
      section: "security-services",
      isOvertime: true,
      weeklyHoursBeforeShift
    });
    assert.equal(result.candidates[0].code, "ordinary_overtime_weekday");
    assert.equal(result.candidates[0].manualReview, true);
    assert.equal(result.candidates[0].percent, undefined);
  }
});

test("security-services nighttime overtime does not require the daytime weekly-hours band", () => {
  const result = resolveHv17PremiumCandidates({
    section: "security-services",
    isOvertime: true,
    isNight: true
  });
  assert.equal(result.candidates[0].percent, 35);
  assert.equal(result.candidates[0].manualReview, false);
});


test("weekly-rest premium changes band after seven consecutive effective workdays", () => {
  for (const [section, withinRate, afterRate] of [
    ["private-security", 30, 40],
    ["security-services", 10, 15]
  ]) {
    const sixthDay = resolveHv17PremiumCandidates({
      section,
      isWeeklyRest: true,
      consecutiveWorkDaysBeforeRecovery: 6
    });
    const seventhDay = resolveHv17PremiumCandidates({
      section,
      isWeeklyRest: true,
      consecutiveWorkDaysBeforeRecovery: 7
    });
    assert.equal(sixthDay.candidates[0].percentOfDailyPay, withinRate);
    assert.equal(seventhDay.candidates[0].percentOfDailyPay, afterRate);
  }
});


test("GPG Sunday hourly allowance is 0.71 EUR for each actual Sunday hour", () => {
  const result = resolveHv17PremiumCandidates({
    section: "private-security",
    isSunday: true
  });
  const candidate = result.candidates.find(item => item.code === "sunday_hourly_allowance");
  assert.ok(candidate);
  assert.equal(candidate.manualReview, false);
  assert.equal(candidate.amount, 0.71);
  assert.equal(candidate.unit, "EUR/hour");
});


test("GPG weekday overtime is 30%, festive overtime 40%, and ordinary festive hours remain under manual review", () => {
  const weekday = resolveHv17PremiumCandidates({
    section: "private-security",
    isOvertime: true
  });
  const holiday = resolveHv17PremiumCandidates({
    section: "private-security",
    isPublicHoliday: true
  });
  const holidayOvertime = resolveHv17PremiumCandidates({
    section: "private-security",
    isPublicHoliday: true,
    isOvertime: true
  });
  assert.equal(weekday.candidates[0].percent, 30);
  assert.equal(weekday.candidates[0].manualReview, false);
  assert.equal(holiday.candidates[0].manualReview, true);
  assert.equal(holiday.candidates[0].percent, undefined);
  assert.match(holiday.candidates[0].condition, /35%/);
  assert.equal(holidayOvertime.candidates[0].manualReview, true);
  assert.equal(holidayOvertime.candidates[1].percent, 40);
  assert.equal(holidayOvertime.candidates[1].manualReview, false);
});

test("GPG weekly-rest overtime 35% requires explicit compensatory-rest confirmation", () => {
  for (const weeklyRestRecoveryConfirmed of [false, undefined, null]) {
    const result = resolveHv17PremiumCandidates({
      section: "private-security",
      isWeeklyRest: true,
      isOvertime: true,
      weeklyRestRecoveryConfirmed
    });
    const overtime = result.candidates.find(item => item.code === "overtime_weekly_rest");
    assert.ok(overtime);
    assert.equal(overtime.manualReview, true);
    assert.equal(overtime.percent, undefined);
  }
  const confirmed = resolveHv17PremiumCandidates({
    section: "private-security",
    isWeeklyRest: true,
    isOvertime: true,
    weeklyRestRecoveryConfirmed: true
  });
  const overtime = confirmed.candidates.find(item => item.code === "overtime_weekly_rest");
  assert.equal(overtime.percent, 35);
  assert.equal(overtime.manualReview, false);
});


test("HV17 vacation and paid-leave entitlements remain distinct by section and work schedule", () => {
  const gpg = getHv17Rules("private-security", "2026-12-13").leaveEntitlements;
  const fiduciary = getHv17Rules("security-services", "2026-12-13").leaveEntitlements;
  assert.deepEqual(gpg.vacationDaysPerYear, { "5+1": 25, "6+1+1": 23, "5+2": 22 });
  assert.equal(gpg.paidLeaveDaysPerYear.technicalOperational["5+1"].fourthNovember, 1);
  assert.equal(gpg.paidLeaveDaysPerYear.technicalOperational["5+1"].total, 14);
  assert.equal(gpg.paidLeaveDaysPerYear.technicalOperational["6+1+1"].absorbedBySchedule, true);
  assert.equal(gpg.paidLeaveDaysPerYear.administrative.fourthNovember, 1);
  assert.equal(gpg.paidLeaveDaysPerYear.administrative.total, 10);
  assert.deepEqual(fiduciary.vacationDaysPerYear, { "5-day-week": 22, "6-day-week": 26 });
  assert.equal(fiduciary.paidLeaveDaysPerYear.exFestivities, 5);
  assert.equal(gpg.applicabilityVerified, true);
  assert.equal(fiduciary.applicabilityVerified, true);
});

test("HV17 sickness rules are versioned separately for GPG and fiduciary profiles", () => {
  for (const section of ["private-security", "security-services"]) {
    const sickness = getHv17Rules(section, "2026-12-13").sickness;
    assert.equal(sickness.comportoDays.multipleEpisodesCalendarYear, 240);
    assert.equal(sickness.comportoDays.singleEpisodeCalendarYear, 300);
    assert.equal(sickness.treatment.firstThreeDaysPercent, 100);
    assert.equal(sickness.treatment.integrationThroughDay, 180);
    assert.ok(sickness.sourceUrl);
  }
});
