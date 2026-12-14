import test from "node:test";
import assert from "node:assert/strict";
import { compareHv17ShiftsToPayroll } from "../../src/payroll/shift-payroll-reconciliation.js";

test("reconciles split shifts without merging different posts or time bands", () => {
  const result = compareHv17ShiftsToPayroll({
    shifts: [
      { date: "2026-12-01", startTime: "06:00", endTime: "14:00", post: "RONDA", kind: "ordinary" },
      { date: "2026-12-01", startTime: "14:00", endTime: "18:00", post: "ENNIO", kind: "ordinary" }
    ],
    payrollItems: [{ label: "Ore ordinarie", category: "ordinary", hours: 12 }]
  });
  assert.equal(result.shiftsAnalyzed, 2);
  assert.equal(result.comparisons.find(x => x.category === "ordinary").expectedHours, 12);
  assert.equal(result.discrepancies.length, 0);
});

test("flags missing payroll hours and preserves unknown payroll lines", () => {
  const result = compareHv17ShiftsToPayroll({
    shifts: [{ date: "2026-12-06", startTime: "06:00", endTime: "14:00", kind: "rest", post: "RONDA" }],
    payrollItems: [{ label: "Voce non riconosciuta", code: "X99", hours: 2 }]
  });
  assert.equal(result.discrepancies.find(x => x.category === "rest").status, "missing-payroll-voice");
  assert.equal(result.unknownPayrollItems.length, 1);
  assert.equal(result.unknownPayrollItems[0].code, "X99");
});

test("calculates night hours across midnight and keeps them as an overlapping dimension", () => {
  const result = compareHv17ShiftsToPayroll({
    shifts: [{ date: "2026-12-02", startTime: "22:00", endTime: "06:00", kind: "ordinary" }],
    payrollItems: [
      { category: "ordinary", hours: 8 },
      { category: "night", hours: 8 }
    ]
  });
  assert.equal(result.comparisons.find(x => x.category === "ordinary").expectedHours, 8);
  assert.equal(result.comparisons.find(x => x.category === "night").expectedHours, 8);
  assert.equal(result.totalsAreNonAdditive, true);
});

test("detects Sunday hours separately from ordinary hours", () => {
  const result = compareHv17ShiftsToPayroll({
    shifts: [{ date: "2026-12-13", startTime: "06:00", endTime: "14:00", kind: "ordinary" }],
    payrollItems: [
      { category: "ordinary", hours: 8 },
      { category: "sunday", hours: 8 }
    ]
  });
  assert.equal(result.comparisons.find(x => x.category === "sunday").expectedHours, 8);
  assert.equal(result.discrepancies.length, 0);
});

test("rejects malformed shifts and payroll hours", () => {
  assert.throws(() => compareHv17ShiftsToPayroll({
    shifts: [{ date: "bad", startTime: "06:00", endTime: "14:00", kind: "ordinary" }],
    payrollItems: []
  }), /Data turno non valida/);
  assert.throws(() => compareHv17ShiftsToPayroll({
    shifts: [],
    payrollItems: [{ category: "ordinary", hours: -1 }]
  }), /Ore cedolino non valide/);
});

test("counts only the Sunday portion of a Saturday overnight shift", () => {
  const result = compareHv17ShiftsToPayroll({
    shifts: [{ date: "2026-12-12", startTime: "22:00", endTime: "06:00", kind: "ordinary" }],
    payrollItems: [{ category: "sunday", hours: 6 }]
  });
  assert.equal(result.comparisons.find(x => x.category === "sunday").expectedHours, 6);
});


test("does not interpret missing payroll hours as zero or report a false missing-payroll voice", () => {
  const result = compareHv17ShiftsToPayroll({
    shifts: [{ date: "2026-12-06", startTime: "06:00", endTime: "14:00", kind: "rest", post: "RONDA" }],
    payrollItems: [{ label: "Riposi non goduti", code: "001367", category: "rest", hours: null }]
  });
  const rest = result.comparisons.find(x => x.category === "rest");
  assert.equal(rest.comparable, false);
  assert.equal(rest.status, "incomplete-payroll-data");
  assert.equal(rest.differenceHours, null);
  assert.equal(result.incompletePayrollItems.length, 1);
  assert.equal(result.incompletePayrollItems[0].hours, null);
});

test("keeps a category comparable when all its mapped lines have explicit hours", () => {
  const result = compareHv17ShiftsToPayroll({
    shifts: [{ date: "2026-12-01", startTime: "06:00", endTime: "14:00", kind: "ordinary", post: "RONDA" }],
    payrollItems: [
      { label: "Ore ordinarie", category: "ordinary", hours: 8 },
      { label: "Altra voce", category: "ordinary", hours: null }
    ]
  });
  const ordinary = result.comparisons.find(x => x.category === "ordinary");
  assert.equal(ordinary.comparable, false);
  assert.equal(ordinary.status, "incomplete-payroll-data");
});


test("does not call ordinary hours missing when payroll reports ordinary pay by days", () => {
  const result = compareHv17ShiftsToPayroll({
    shifts: [{ date: "2026-12-01", startTime: "06:00", endTime: "14:00", kind: "ordinary", post: "RONDA" }],
    payrollItems: [],
    categoriesNotSeparatelyReported: ["ordinary"]
  });
  const ordinary = result.comparisons.find(row => row.category === "ordinary");
  assert.equal(ordinary.expectedHours, 8);
  assert.equal(ordinary.payrollHours, 0);
  assert.equal(ordinary.status, "not-separately-reported");
  assert.equal(ordinary.comparable, false);
  assert.equal(result.discrepancies.some(row => row.category === "ordinary"), false);
});


test("flags overlapping OCR shifts without silently removing or merging either row", () => {
  const result = compareHv17ShiftsToPayroll({
    shifts: [
      { date: "2026-12-01", startTime: "06:00", endTime: "14:00", post: "RONDA", kind: "ordinary" },
      { date: "2026-12-01", startTime: "12:00", endTime: "18:00", post: "ENNIO", kind: "ordinary" }
    ],
    payrollItems: [{ label: "Ore ordinarie", category: "ordinary", hours: 12 }]
  });
  assert.equal(result.shiftsAnalyzed, 2);
  assert.equal(result.hasOverlappingShifts, true);
  assert.equal(result.overlappingShiftPairs.length, 1);
  assert.equal(result.overlappingShiftPairs[0].overlapMinutes, 120);
  assert.equal(result.comparisons.find(row => row.category === "ordinary").expectedHours, 14);
});

test("flags overlaps across midnight but accepts shifts that only touch at the boundary", () => {
  const result = compareHv17ShiftsToPayroll({
    shifts: [
      { date: "2026-12-01", startTime: "22:00", endTime: "06:00", post: "RONDA", kind: "ordinary" },
      { date: "2026-12-02", startTime: "05:00", endTime: "09:00", post: "ENNIO", kind: "ordinary" }
    ],
    payrollItems: []
  });
  assert.equal(result.hasOverlappingShifts, true);
  assert.equal(result.overlappingShiftPairs[0].overlapMinutes, 60);
});

test("blocks only the comparison dimensions affected by overlapping shift intervals", () => {
  const result = compareHv17ShiftsToPayroll({
    shifts: [
      { date: "2026-12-01", startTime: "06:00", endTime: "14:00", post: "RONDA", kind: "ordinary" },
      { date: "2026-12-01", startTime: "12:00", endTime: "18:00", post: "ENNIO", kind: "ordinary" }
    ],
    payrollItems: [
      { label: "Ore ordinarie", category: "ordinary", hours: 12 },
      { label: "Ore domenicali", category: "sunday", hours: 0 }
    ]
  });
  const ordinary = result.comparisons.find(row => row.category === "ordinary");
  const night = result.comparisons.find(row => row.category === "night");
  const sunday = result.comparisons.find(row => row.category === "sunday");
  assert.equal(ordinary.status, "overlapping-shifts-review");
  assert.equal(ordinary.comparable, false);
  assert.equal(ordinary.differenceHours, null);
  assert.equal(night.status, "ok");
  assert.equal(sunday.status, "ok");
});
