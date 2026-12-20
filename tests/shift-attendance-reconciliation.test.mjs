import test from "node:test";
import assert from "node:assert/strict";
import { reconcileShiftAttendance } from "../src/core/payroll/shift-attendance-reconciliation.mjs";

test("splits an overnight shift across both calendar dates before comparing attendance", () => {
  const result = reconcileShiftAttendance({
    shifts: [
      { date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00", post: "Psichiatria" },
      { date: "2026-09-20", type: "turno", start_time: "06:00", end_time: "14:00", post: "Area Verde" },
      { date: "2026-09-21", type: "turno", start_time: "06:00", end_time: "14:00", post: "Varco Storelli" },
      { date: "2026-09-21", type: "turno", start_time: "14:00", end_time: "18:00", post: "PS Oculistico" }
    ],
    attendance: [
      { date: "2026-09-18", ordinary_hours: 2, overtime_hours: 0 },
      { date: "2026-09-19", ordinary_hours: 6, overtime_hours: 0 },
      { date: "2026-09-20", ordinary_hours: 7.25, overtime_hours: 0.75 },
      { date: "2026-09-21", ordinary_hours: 7.25, overtime_hours: 4.75 }
    ]
  });
  const overnight = result.days.find(day => day.date === "2026-09-18");
  assert.equal(overnight.status, "matched");
  assert.equal(overnight.shiftMinutes, 120);
  assert.equal(overnight.attendanceMinutes, 120);
  const followingDay = result.days.find(day => day.date === "2026-09-19");
  assert.equal(followingDay.status, "matched");
  assert.equal(followingDay.shiftMinutes, 360);
  assert.equal(followingDay.attendanceMinutes, 360);
  assert.equal(result.days.find(day => day.date === "2026-09-20").status, "matched");
  assert.equal(result.days.find(day => day.date === "2026-09-21").status, "matched");
  assert.equal(result.overnightSplitCount, 1);
  assert.equal(result.status, "matched");
});

test("matches multiple shifts on one service date against ordinary plus overtime attendance", () => {
  const result = reconcileShiftAttendance({
    shifts: [
      { date: "2026-09-21", type: "turno", hours: 8, post: "Post A" },
      { date: "2026-09-21", type: "turno", hours: 4, post: "Post B" }
    ],
    attendance: [{ date: "2026-09-21", ordinary_hours: 8, overtime_hours: 4, ferie_hours: null }]
  });
  assert.equal(result.status, "matched");
  assert.equal(result.days[0].shiftMinutes, 720);
  assert.equal(result.days[0].attendanceMinutes, 720);
});

test("Securpol 13–19 November 2026 aligns overnight and split shifts with daily attendance", () => {
  const result = reconcileShiftAttendance({
    shifts: [
      {date:"2026-11-13",type:"turno",start_time:"22:00",end_time:"06:00",post:"Farmacia Modugno"},
      {date:"2026-11-15",type:"turno",start_time:"06:00",end_time:"14:00",post:"Psichiatria"},
      {date:"2026-11-15",type:"turno",start_time:"14:00",end_time:"18:00",post:"Varco Storelli"},
      {date:"2026-11-16",type:"turno",start_time:"06:00",end_time:"14:00",post:"Varco Ennio"},
      {date:"2026-11-16",type:"turno",start_time:"14:00",end_time:"18:00",post:"PS Oculistico"},
      {date:"2026-11-17",type:"turno",start_time:"06:00",end_time:"14:00",post:"Area Verde"},
      {date:"2026-11-17",type:"turno",start_time:"14:00",end_time:"18:00",post:"PS Oculistico"},
      {date:"2026-11-18",type:"turno",start_time:"18:00",end_time:"06:00",post:"Psichiatria"},
      {date:"2026-11-19",type:"turno",start_time:"22:00",end_time:"06:00",post:"Triage"}
    ],
    attendance: [
      {date:"2026-11-13",ordinary_hours:2,overtime_hours:0},
      {date:"2026-11-14",ordinary_hours:6,overtime_hours:0},
      {date:"2026-11-15",ordinary_hours:7.25,overtime_hours:4.75},
      {date:"2026-11-16",ordinary_hours:7.25,overtime_hours:4.75},
      {date:"2026-11-17",ordinary_hours:7.25,overtime_hours:4.75},
      {date:"2026-11-18",ordinary_hours:6,overtime_hours:0},
      {date:"2026-11-19",ordinary_hours:7.25,overtime_hours:0.75},
      {date:"2026-11-20",ordinary_hours:6,overtime_hours:0}
    ]
  });
  assert.equal(result.days.find(day=>day.date==="2026-11-15").status,"matched");
  assert.equal(result.days.find(day=>day.date==="2026-11-16").status,"matched");
  assert.equal(result.days.find(day=>day.date==="2026-11-17").status,"matched");
  assert.equal(result.days.find(day=>day.date==="2026-11-13").status,"matched");
  assert.equal(result.days.find(day=>day.date==="2026-11-14").status,"matched");
  assert.equal(result.days.find(day=>day.date==="2026-11-18").status,"matched");
  assert.equal(result.days.find(day=>day.date==="2026-11-19").status,"matched");
  assert.equal(result.differenceDayCount,0);
  assert.equal(result.overnightSplitCount,3);
  assert.equal(result.overnightReviewDayCount,0);
});

test("reports hour differences and missing dates across the two sources", () => {
  const result = reconcileShiftAttendance({
    shifts: [{ date: "2026-09-20", type: "turno", hours: 8, post: "Post A" }],
    attendance: [
      { date: "2026-09-20", ordinary_hours: 7, overtime_hours: 0 },
      { date: "2026-09-21", ordinary_hours: 8, overtime_hours: 0 }
    ]
  });
  assert.equal(result.status, "attention");
  assert.equal(result.differenceDayCount, 2);
  assert.equal(result.days.find(day => day.date === "2026-09-20").status, "extra_app_hours");
  assert.equal(result.days.find(day => day.date === "2026-09-21").status, "missing_in_app");
  assert.deepEqual(result.missingInAppDates, ["2026-09-21"]);
  assert.deepEqual(result.extraAppDates, ["2026-09-20"]);
  assert.deepEqual(result.excluded.attendanceDatesWithoutShift, ["2026-09-21"]);
});

test("does not count leave or unworked rest as worked shifts", () => {
  const result = reconcileShiftAttendance({
    shifts: [
      { date: "2026-09-12", type: "ferie", hours: 8 },
      { date: "2026-09-13", type: "riposo", hours: 0 }
    ],
    attendance: [{ date: "2026-09-12", ordinary_hours: 0, overtime_hours: 0 }]
  });
  assert.equal(result.status, "incomplete");
  assert.equal(result.comparedDayCount, 0);
});

test("compares the two daily portions of an overnight shift instead of suppressing the comparison", () => {
  const result = reconcileShiftAttendance({
    shifts: [{ date: "2026-09-18", type: "turno", hours: 8, start_time: "22:00", end_time: "06:00", post: "Post A" }],
    attendance: [
      { date: "2026-09-18", ordinary_hours: 2, overtime_hours: 0 },
      { date: "2026-09-19", ordinary_hours: 6, overtime_hours: 0 }
    ]
  });
  assert.equal(result.status, "matched");
  assert.deepEqual(result.days.map(day => day.status), ["matched", "matched"]);
  assert.equal(result.totals.comparableDayCount, 2);
});

test("shows app shifts missing from the employer attendance statement and reports invalid shifts", () => {
  const result = reconcileShiftAttendance({
    shifts: [
      { date: "2026-09-20", type: "turno", hours: 8 },
      { date: "not-a-date", type: "turno", hours: 8 }
    ],
    attendance: []
  });
  assert.equal(result.status, "attention");
  assert.equal(result.excluded.invalidShiftCount, 1);
  assert.equal(result.days[0].status, "missing_in_statino");
  assert.deepEqual(result.missingInStatinoDates, ["2026-09-20"]);
  assert.deepEqual(result.excluded.shiftDatesWithoutAttendance, ["2026-09-20"]);
});

// Regression suite for the isolated phase-2 comparison engine.

test("sums multiple attendance rows for the same service date", () => {
  const result = reconcileShiftAttendance({
    shifts: [{ date: "2026-09-21", type: "turno", hours: 8, post: "Post A" }],
    attendance: [
      { date: "2026-09-21", ordinary_hours: 4, overtime_hours: 0 },
      { date: "2026-09-21", ordinary_hours: 4, overtime_hours: 0 }
    ]
  });
  assert.equal(result.status, "matched");
  assert.equal(result.days[0].attendanceMinutes, 480);
});

test("marks missing app hours in red-alert category with exact missing minutes", () => {
  const result = reconcileShiftAttendance({
    shifts: [{ date: "2026-09-22", type: "turno", hours: 6 }],
    attendance: [{ date: "2026-09-22", ordinary_hours: 8, overtime_hours: 0 }]
  });
  assert.equal(result.days[0].status, "missing_app_hours");
  assert.equal(result.days[0].missingAppMinutes, 120);
  assert.deepEqual(result.missingInAppDates, ["2026-09-22"]);
});

test("does not flag a rest-only date as missing work in the app", () => {
  const result = reconcileShiftAttendance({
    shifts: [{ date: "2026-09-23", type: "riposo", hours: 0 }],
    attendance: [{ date: "2026-09-23", ordinary_hours: 0, overtime_hours: 0 }]
  });
  assert.equal(result.status, "incomplete");
  assert.equal(result.days.length, 0);
});

test("falls back to clock times when shift hours are blank", () => {
  const result = reconcileShiftAttendance({
    shifts: [{ date: "2026-09-21", type: "turno", hours: "", start_time: "06:00", end_time: "14:00", post: "Post A" }],
    attendance: [{ date: "2026-09-21", ordinary_hours: 8, overtime_hours: 0 }]
  });
  assert.equal(result.status, "matched");
  assert.equal(result.days[0].shiftMinutes, 480);
});


test("includes explicitly worked compensatory rest and excludes the unworked weekly rest", () => {
  const result = reconcileShiftAttendance({
    shifts: [
      { date: "2026-09-10", type: "riposo", hours: 0 },
      { date: "2026-09-11", type: "riposo_compensativo_lavorato", hours: 8, start_time: "06:00", end_time: "14:00" }
    ],
    attendance: [
      { date: "2026-09-10", ordinary_hours: 0, overtime_hours: 0 },
      { date: "2026-09-11", ordinary_hours: 8, overtime_hours: 0 }
    ]
  });
  assert.equal(result.status, "matched");
  assert.equal(result.comparedDayCount, 1);
  assert.deepEqual(result.excluded.shiftDatesWithoutAttendance, []);
  assert.deepEqual(result.days.map(day => day.date), ["2026-09-11"]);
});

test("G4 November 2026 compares overnight portions against the correct attendance dates", () => {
  const result = reconcileShiftAttendance({
    shifts: [
      {date:"2026-11-16",type:"turno",start_time:"08:00",end_time:"16:00",post:"Ginecologia Ostetricia"},
      {date:"2026-11-17",type:"turno",start_time:"06:00",end_time:"14:00",post:"Padiglione Oculistico"},
      {date:"2026-11-18",type:"turno",start_time:"14:00",end_time:"22:00",post:"Psichiatria"},
      {date:"2026-11-19",type:"turno",start_time:"22:00",end_time:"06:00",post:"Neuropsichiatria Infantile"},
      {date:"2026-11-20",type:"turno",start_time:"22:00",end_time:"06:00",post:"PS Camera Calda"},
      {date:"2026-11-21",type:"turno",start_time:"22:00",end_time:"06:00",post:"PS Camera Calda"},
      {date:"2026-11-22",type:"riposo",post:""}
    ],
    attendance: [
      {date:"2026-11-16",ordinary_hours:8,overtime_hours:0},
      {date:"2026-11-17",ordinary_hours:8,overtime_hours:0},
      {date:"2026-11-18",ordinary_hours:8,overtime_hours:0},
      {date:"2026-11-19",ordinary_hours:2,overtime_hours:0},
      {date:"2026-11-20",ordinary_hours:8,overtime_hours:0},
      {date:"2026-11-21",ordinary_hours:8,overtime_hours:0},
      {date:"2026-11-22",ordinary_hours:6,overtime_hours:0}
    ]
  });
  assert.equal(result.days.find(day=>day.date==="2026-11-16").status,"matched");
  assert.equal(result.days.find(day=>day.date==="2026-11-17").status,"matched");
  assert.equal(result.days.find(day=>day.date==="2026-11-18").status,"matched");
  for (const date of ["2026-11-19","2026-11-20","2026-11-21"]) {
    assert.equal(result.days.find(day=>day.date===date).status,"matched");
  }
  assert.equal(result.differenceDayCount,0);
  assert.equal(result.overnightSplitCount,3);
  assert.equal(result.overnightReviewDayCount,0);
});


test("classifies balanced daily offsets as date attribution review, not missing or extra hours", () => {
  const result = reconcileShiftAttendance({
    shifts: [
      { date: "2026-11-05", type: "turno", hours: 6 },
      { date: "2026-11-12", type: "turno", hours: 6 }
    ],
    attendance: [
      { date: "2026-11-02", ordinary_hours: 6, overtime_hours: 0 },
      { date: "2026-11-10", ordinary_hours: 6, overtime_hours: 0 }
    ]
  });
  assert.equal(result.status, "review_required");
  assert.equal(result.differenceDayCount, 0);
  assert.equal(result.dateAllocationReviewDayCount, 4);
  assert.ok(result.days.every(day => day.status === "date_allocation_review"));
  assert.equal(result.totals.shiftMinutes, result.totals.attendanceMinutes);
});
