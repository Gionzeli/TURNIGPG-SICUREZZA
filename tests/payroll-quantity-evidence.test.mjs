import test from "node:test";
import assert from "node:assert/strict";
import { reconcilePayrollQuantityEvidence } from "../src/core/payroll/payroll-quantity-evidence.mjs";

test("flags a 45-minute difference between Securpol shift candidates and payslip/statino overtime", () => {
  const result = reconcilePayrollQuantityEvidence({
    scheduleSystem: "6+1+1",
    payrollLines: [
      { label: "Straordinario 30%", quantity: "40,50000", unit: "ORE" }
    ],
    overtimeAnalysis: { status: "analysis_only", totalCandidateMinutes: 39 * 60 + 45 },
    attendance: { totals: { straordinario: 40.5 } }
  });
  assert.equal(result.status, "review");
  assert.equal(result.shiftCandidateHours, 39.75);
  assert.equal(result.payslipOvertimeHours, 40.5);
  assert.equal(result.attendanceOvertimeHours, 40.5);
  assert.equal(result.differences.shiftVsPayslipMinutes, -45);
  assert.equal(result.differences.shiftVsAttendanceMinutes, -45);
  assert.equal(result.differences.payslipVsAttendanceMinutes, 0);
});

test("returns matched when shift, payslip and attendance quantities agree", () => {
  const result = reconcilePayrollQuantityEvidence({
    scheduleSystem: "6+1+1",
    payrollLines: [
      { label: "Straordinario feriale", quantity: "12,50000", unit: "ORE" }
    ],
    overtimeAnalysis: { status: "analysis_only", totalCandidateMinutes: 750 },
    attendance: { totals: { straordinario: 12.5 } }
  });
  assert.equal(result.status, "matched");
  assert.deepEqual(result.differences, {
    shiftVsPayslipMinutes: 0,
    shiftVsAttendanceMinutes: 0,
    payslipVsAttendanceMinutes: 0
  });
});

test("does not compare overtime when the schedule system was not explicitly selected", () => {
  const result = reconcilePayrollQuantityEvidence({
    payrollLines: [{ label: "Straordinario", quantity: "8,00", unit: "ORE" }],
    overtimeAnalysis: { status: "analysis_only", totalCandidateMinutes: 480 }
  });
  assert.equal(result.status, "not_applicable");
});

test("does not guess units or quantities from an unreadable overtime row", () => {
  const result = reconcilePayrollQuantityEvidence({
    scheduleSystem: "6+1+1",
    payrollLines: [{ label: "Straordinario", quantity: "8,00", unit: null }],
    overtimeAnalysis: { status: "analysis_only", totalCandidateMinutes: 480 }
  });
  assert.equal(result.status, "paid_quantity_incomplete");
  assert.equal(result.unreadableOvertimeLineCount, 1);
});


test("Securpol November 2026 matches 90h between payslip and attendance without guessing daily overtime", () => {
  const result = reconcilePayrollQuantityEvidence({
    scheduleSystem: "6+1+1",
    payrollLines: [
      { label: "Straordinario 30%", quantity: "85,25000", unit: "ORE" },
      { label: "Straordinario 40%", quantity: "4,75000", unit: "ORE" }
    ],
    attendance: { totals: { straordinario: "90,00" } }
  });
  assert.equal(result.payslipOvertimeHours, 90);
  assert.equal(result.attendanceOvertimeHours, 90);
  assert.equal(result.differences.payslipVsAttendanceMinutes, 0);
  assert.equal(result.status, "matched");
  assert.match(result.note, /coincide con quello dello statino/);
});

test("uses imported daily attendance overtime when no totals wrapper is supplied", () => {
  const result = reconcilePayrollQuantityEvidence({
    payrollLines: [{label:"Straordinario 30%",quantity:"40,50000",unit:"ORE"}],
    overtimeAnalysis: {status:"analysis_only",totalCandidateMinutes:2430},
    attendance: [
      {date:"2026-09-16",overtime_hours:0.75},
      {date:"2026-09-17",overtime_hours:4.75},
      {date:"2026-09-18",overtime_hours:1.5},
      {date:"2026-09-20",overtime_hours:0.75}
    ],
    scheduleSystem:"6+1+1"
  });
  assert.equal(result.attendanceOvertimeHours,7.75);
  assert.equal(result.differences.shiftVsAttendanceMinutes,1965);
  assert.equal(result.differences.payslipVsAttendanceMinutes,1965);
});

test("flags a payslip versus attendance overtime mismatch even when shift PDF evidence is missing", () => {
  const result = reconcilePayrollQuantityEvidence({
    scheduleSystem: "6+1+1",
    payrollLines: [{ label: "Straordinario 30%", quantity: "40,50000", unit: "ORE" }],
    attendance: { totals: { straordinario: "39,75000" } }
  });
  assert.equal(result.status, "review");
  assert.equal(result.shiftCandidateHours, null);
  assert.equal(result.payslipOvertimeHours, 40.5);
  assert.equal(result.attendanceOvertimeHours, 39.75);
  assert.equal(result.differences.payslipVsAttendanceMinutes, 45);
});
