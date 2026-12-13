import test from "node:test";
import assert from "node:assert/strict";
import { extractSecurpolAttendanceSummary, compareSecurpolAttendanceOvertime } from "../../src/payroll/securpol-attendance-summary.js";

const statino = "Ore ordinarie 94,15hm FE FERIE 79,45hm ST STRAORDINARIO 40,30hm";

test("extracts Securpol attendance totals and converts hours/minutes correctly", () => {
  const result = extractSecurpolAttendanceSummary([{ pageNumber: 1, text: statino }]);
  assert.equal(result.status, "extracted");
  assert.equal(result.pageNumber, 1);
  assert.equal(result.values.ordinaryHours, 94.25);
  assert.equal(result.values.vacationHours, 79.75);
  assert.equal(result.values.overtimeHours, 40.5);
});

test("does not interpret invalid minute values or incomplete summaries", () => {
  const invalid = extractSecurpolAttendanceSummary([{ pageNumber: 1, text: "Ore ordinarie 94,75hm FERIE 79,45hm STRAORDINARIO 40,30hm" }]);
  assert.equal(invalid.status, "manual-review");
  const incomplete = extractSecurpolAttendanceSummary([{ pageNumber: 1, text: "Ore ordinarie 94,15hm STRAORDINARIO 40,30hm" }]);
  assert.equal(incomplete.status, "manual-review");
});

test("requires one unique attendance summary page", () => {
  const result = extractSecurpolAttendanceSummary([{ pageNumber: 1, text: statino }, { pageNumber: 2, text: statino }]);
  assert.equal(result.status, "manual-review");
  assert.equal(result.values, null);
});

test("reconciles statino overtime 40h30m with payroll 40.50 decimal hours", () => {
  const attendanceSummary = extractSecurpolAttendanceSummary([{ pageNumber: 1, text: statino }]);
  const result = compareSecurpolAttendanceOvertime({
    attendanceSummary,
    payrollLines: [{ code: "Z40030", label: "Straordinario 30%", payrollRole: "overtime-30", quantityUnit: "hours", quantity: 40.5 }]
  });
  assert.equal(result.status, "match");
  assert.equal(result.attendanceOvertimeHours, 40.5);
  assert.equal(result.payrollOvertimeHours, 40.5);
  assert.equal(result.differenceHours, 0);
});

test("flags overtime quantity mismatches and ambiguous payroll rows", () => {
  const attendanceSummary = extractSecurpolAttendanceSummary([{ pageNumber: 1, text: statino }]);
  const mismatch = compareSecurpolAttendanceOvertime({ attendanceSummary, payrollLines: [{ payrollRole: "overtime-30", quantityUnit: "hours", quantity: 40 }] });
  assert.equal(mismatch.status, "hours-mismatch");
  assert.equal(mismatch.differenceHours, -0.5);
  const ambiguous = compareSecurpolAttendanceOvertime({ attendanceSummary, payrollLines: [
    { payrollRole: "overtime-30", quantityUnit: "hours", quantity: 40.5 },
    { payrollRole: "overtime-30", quantityUnit: "hours", quantity: 1 }
  ] });
  assert.equal(ambiguous.status, "manual-review");
});