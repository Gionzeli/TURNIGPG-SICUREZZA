import test from "node:test";
import assert from "node:assert/strict";
import { compareConfirmedShiftAndPayroll } from "../src/shift-payroll-reconciliation.js";

test("compares only reviewed paid hours and flags deterministic discrepancies", () => {
  const shifts = [{ date: "2026-12-07", restDay: true, shifts: [{ start: "22:00", end: "06:00" }] }];
  const fields = [
    ["paid_hours_total", "7,5"],
    ["paid_night_hours", "8"],
    ["paid_sunday_hours", "0"],
    ["paid_holiday_hours", "0"],
    ["paid_worked_rest_hours", "2"]
  ].map(([field_key, candidate]) => ({
    id: field_key, field_key, field_value: { candidate }, verification_status: "confirmed"
  }));
  const result = compareConfirmedShiftAndPayroll(shifts, fields);
  assert.equal(result.comparisons.find(x => x.fieldKey === "paid_hours_total").status, "mismatch");
  assert.equal(result.comparisons.find(x => x.fieldKey === "paid_hours_total").differenceMinutes, 30);
  assert.equal(result.comparisons.find(x => x.fieldKey === "paid_night_hours").status, "matched");
  assert.equal(result.comparisons.find(x => x.fieldKey === "paid_worked_rest_hours").status, "matched");
});

test("does not compare an unreviewed payroll quantity", () => {
  const shifts = [{ date: "2026-12-07", shifts: [{ start: "08:00", end: "16:00" }] }];
  const result = compareConfirmedShiftAndPayroll(shifts, [{
    id: "x", field_key: "paid_hours_total", field_value: { candidate: "8" }, verification_status: "pending"
  }]);
  assert.equal(result.comparisons.find(x => x.fieldKey === "paid_hours_total").status, "not_found");
});


test("compares confirmed ordinary plus overtime hours when no paid total is printed", () => {
  const shifts = [
    { date: "2026-12-01", shifts: [{ start: "06:00", end: "18:00" }] },
    { date: "2026-12-02", shifts: [{ start: "06:00", end: "18:00" }] },
    { date: "2026-12-03", shifts: [{ start: "06:00", end: "18:00" }] },
    { date: "2026-12-04", shifts: [{ start: "06:00", end: "12:00" }] }
  ];
  const fields = [
    ["paid_ordinary_hours", "40,5"],
    ["paid_overtime_hours", "1,5"]
  ].map(([field_key, candidate]) => ({
    id: field_key, field_key, field_value: { candidate }, verification_status: "confirmed"
  }));
  const result = compareConfirmedShiftAndPayroll(shifts, fields);
  const comparison = result.comparisons.find(item => item.fieldKey === "paid_ordinary_plus_overtime_hours");
  assert.equal(comparison.workedMinutes, 2520);
  assert.equal(comparison.paidMinutes, 2520);
  assert.equal(comparison.status, "matched");
  assert.equal(result.payrollHoursBreakdown.ordinary.minutes, 2430);
  assert.equal(result.payrollHoursBreakdown.overtime.minutes, 90);
});

test("does not sum an unconfirmed ordinary or overtime payroll quantity", () => {
  const shifts = [{ date: "2026-12-01", shifts: [{ start: "08:00", end: "16:00" }] }];
  const fields = [
    ["paid_ordinary_hours", "8", "confirmed"],
    ["paid_overtime_hours", "2", "pending"]
  ].map(([field_key, candidate, verification_status]) => ({
    id: field_key, field_key, field_value: { candidate }, verification_status
  }));
  const result = compareConfirmedShiftAndPayroll(shifts, fields);
  assert.equal(result.comparisons.some(item => item.fieldKey === "paid_ordinary_plus_overtime_hours"), false);
  assert.equal(result.payrollHoursBreakdown.overtime.status, "not_found");
});
