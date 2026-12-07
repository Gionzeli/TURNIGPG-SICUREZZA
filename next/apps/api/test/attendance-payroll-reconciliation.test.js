import test from "node:test";
import assert from "node:assert/strict";
import { compareAttendanceSummaryAndPayroll } from "../src/attendance-payroll-reconciliation.js";
import { findAttendanceCandidates } from "../src/attendance-candidates.js";

const attendance = [{
  field_key: "attendance_summary",
  field_value: { ordinaryMinutes: 94 * 60 + 15, codeTotals: [{ code: "ST", minutes: 40 * 60 + 30 }] },
  verification_status: "confirmed"
}];
const payroll = [
  { id: "ordinary", field_key: "paid_ordinary_hours", field_value: { candidate: "94,25" }, verification_status: "confirmed" },
  { id: "overtime", field_key: "paid_overtime_hours", field_value: { candidate: "40,50" }, verification_status: "confirmed" }
];

test("converts statino hours:minutes and Zucchetti payroll decimal hours correctly", () => {
  const report = compareAttendanceSummaryAndPayroll(attendance, payroll);
  assert.equal(report.status, "matched");
  assert.deepEqual(report.comparisons.map(item => ({
    fieldKey: item.fieldKey, attendanceMinutes: item.attendanceMinutes,
    payrollMinutes: item.payrollMinutes, differenceMinutes: item.differenceMinutes,
    status: item.status
  })), [
    { fieldKey: "paid_ordinary_hours", attendanceMinutes: 5655, payrollMinutes: 5655, differenceMinutes: 0, status: "matched" },
    { fieldKey: "paid_overtime_hours", attendanceMinutes: 2430, payrollMinutes: 2430, differenceMinutes: 0, status: "matched" }
  ]);
});

test("does not compare unconfirmed payroll hours", () => {
  const report = compareAttendanceSummaryAndPayroll(attendance, [
    { ...payroll[0], field_value: { candidate: "94,15" } }, { ...payroll[1], verification_status: "pending" }
  ]);
  assert.equal(report.comparisons[0].status, "matched");
  assert.equal(report.comparisons[1].status, "not_found");
  assert.equal(report.status, "partially_reconciled");
});

test("rejects ambiguous or malformed hours and does not infer a missing statino", () => {
  const invalid = compareAttendanceSummaryAndPayroll(attendance, [
    payroll[0], { ...payroll[1], field_value: { candidate: "40,75" } }
  ]);
  assert.equal(invalid.comparisons[1].status, "invalid_value");
  const missing = compareAttendanceSummaryAndPayroll([], payroll);
  assert.equal(missing.status, "attendance_not_confirmed");
});


test("connects the real Securpol statino summary format to the deterministic comparison", () => {
  const extracted = findAttendanceCandidates([{
    pageNumber: 1,
    text: [
      "GIORNO ORE ORDINARIE STRAORDINARIE GIUSTIFICATIVI TIMBRATURE",
      "PERIODO DI RIFERIMENTO Settembre 2026",
      "Ore ordinarie 94,15hm",
      "FE FERIE 79,45hm",
      "ST STRAORDINARIO 40,30hm"
    ].join("\n")
  }]).find(row => row.fieldKey === "attendance_summary");
  const report = compareAttendanceSummaryAndPayroll([
    { field_key: "attendance_summary", field_value: extracted.candidateValue, verification_status: "confirmed" }
  ], payroll);
  assert.deepEqual(report.comparisons.map(item => [item.fieldKey, item.attendanceMinutes, item.payrollMinutes, item.status]), [
    ["paid_ordinary_hours", 5655, 5655, "matched"],
    ["paid_overtime_hours", 2430, 2430, "matched"]
  ]);
});


test("detects the requested 42-hour versus 40.50-decimal-hour overtime difference", () => {
  const report = compareAttendanceSummaryAndPayroll([{
    field_key: "attendance_summary",
    field_value: { ordinaryMinutes: 0, codeTotals: [{ code: "ST", minutes: 42 * 60 }] },
    verification_status: "confirmed"
  }], [{
    field_key: "paid_overtime_hours",
    field_value: { candidate: "40,50" },
    verification_status: "confirmed"
  }]);
  assert.equal(report.comparisons[1].attendanceMinutes, 2520);
  assert.equal(report.comparisons[1].payrollMinutes, 2430);
  assert.equal(report.comparisons[1].differenceMinutes, 90);
  assert.equal(report.comparisons[1].status, "mismatch");
});
