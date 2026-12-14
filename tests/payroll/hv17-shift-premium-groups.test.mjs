import test from "node:test";
import assert from "node:assert/strict";
import { buildHv17PremiumGroupsFromShifts, mapKnownHv17PremiumCandidateRoles } from "../../src/payroll/hv17-shift-premium-groups.js";

const base = {
  weeklyRestDates: [],
  nightWindowStart: "22:00",
  nightWindowEnd: "06:00",
  referenceDate: "2026-12-01"
};

test("splits an overnight shift at midnight and counts Sunday hours only on Sunday", () => {
  const result = buildHv17PremiumGroupsFromShifts({
    ...base,
    shifts: [{
      date: "2026-12-05",
      startTime: "22:00",
      endTime: "06:00",
      post: "POSTO FISSO"
    }]
  });
  assert.equal(result.shiftDetails[0].totalMinutes, 480);
  assert.equal(result.groups.length, 2);
  const saturday = result.groups.find(group => group.date === "2026-12-05");
  const sunday = result.groups.find(group => group.date === "2026-12-06");
  assert.equal(saturday.quantities.sunday_hourly_allowance, undefined);
  assert.equal(sunday.isSunday, true);
  assert.equal(sunday.isNight, true);
  assert.equal(sunday.quantities.sunday_hourly_allowance, 6);
  assert.equal(sunday.quantities.night_attendance_allowance, undefined);
  assert.equal(result.overtimeAutoClassified, false);
});

test("creates a single weekly-rest compensation event for a date split into day and night bands", () => {
  const result = buildHv17PremiumGroupsFromShifts({
    ...base,
    weeklyRestDates: ["2026-12-06"],
    shifts: [{
      date: "2026-12-06",
      startTime: "20:00",
      endTime: "08:00",
      post: "POSTO FISSO"
    }]
  });
  const restEvents = result.groups.filter(group => group.quantities.weekly_rest_compensation === 1);
  assert.equal(restEvents.length, 1);
  assert.equal(restEvents[0].date, "2026-12-06");
});

test("counts a GPG night attendance once per night-service date when its type is explicit", () => {
  const result = buildHv17PremiumGroupsFromShifts({
    ...base,
    nightAttendanceType: "fixed-post-or-control-room",
    shifts: [{
      date: "2026-12-06",
      startTime: "22:00",
      endTime: "06:00",
      post: "POSTO FISSO"
    }]
  });
  assert.equal(result.groups.length, 2);
  assert.equal(result.groups.filter(group => group.quantities.night_attendance_allowance === 1).length, 1);
  assert.equal(result.groups.find(group => group.quantities.night_attendance_allowance === 1).date, "2026-12-06");
});


test("maps only the explicit fixed-post daytime risk allowance to its verified ledger role", () => {
  const result = buildHv17PremiumGroupsFromShifts({
    ...base,
    riskAttendanceType: "fixed-post-or-control-room",
    riskServiceDates: ["2026-12-07"],
    shifts: [{
      date: "2026-12-07",
      startTime: "08:00",
      endTime: "16:00",
      post: "POSTO FISSO"
    }]
  });
  const group = result.groups[0];
  assert.equal(group.quantities.risk_attendance_allowance, 1);
  assert.deepEqual(mapKnownHv17PremiumCandidateRoles({
    section: "private-security",
    groups: result.groups,
    payrollLines: [{ payrollRole: "fixed-day-post-allowance" }]
  }), { risk_attendance_allowance: "fixed-day-post-allowance" });
});
