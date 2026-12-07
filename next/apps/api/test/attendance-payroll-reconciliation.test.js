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

test("compares Securpol statino hours using hours,minutes notation rather than decimal hours", () => {
  const report = compareAttendanceSummaryAndPayroll(attendance, payroll);
  assert.equal(report.status, "differences_found");
  assert.deepEqual(report.comparisons.map(item => ({
    fieldKey: item.fieldKey, attendanceMinutes: item.attendanceMinutes,
    payrollMinutes: item.payrollMinutes, differenceMinutes: item.differenceMinutes,
    status: item.status
  })), [
    { fieldKey: "paid_ordinary_hours", attendanceMinutes: 5655, payrollMinutes: 5665, differenceMinutes: -10, status: "mismatch" },
    { fieldKey: "paid_overtime_hours", attendanceMinutes: 2430, payrollMinutes: 2450, differenceMinutes: -20, status: "mismatch" }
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
    ["paid_ordinary_hours", 5655, 5665, "mismatch"],
    ["paid_overtime_hours", 2430, 2450, "mismatch"]
  ]);
});
