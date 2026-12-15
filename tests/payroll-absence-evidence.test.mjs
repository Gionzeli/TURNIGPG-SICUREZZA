import test from "node:test";
import assert from "node:assert/strict";
import { analyzePayrollLines } from "../src/core/payroll/payroll-line-classifier.mjs";
import { reconcileAbsenceEvidence } from "../src/core/payroll/payroll-absence-evidence.mjs";

test("classifies vacation, paid leave and sickness as distinct payroll causes", () => {
  const result = analyzePayrollLines([
    { label: "Ferie godute" },
    { label: "Permessi ROL" },
    { label: "Integrazione malattia" }
  ]);
  assert.deepEqual(result.lines.map(line => line.category), ["vacation", "paid_leave", "sickness"]);
});

test("matches only explicit attendance causes and never treats worked hours as leave", () => {
  const payrollLineAnalysis = analyzePayrollLines([
    { label: "Ferie godute" },
    { label: "Permessi ROL" },
    { label: "Malattia" },
    { label: "Riposo compensativo" }
  ]);
  const result = reconcileAbsenceEvidence({
    payrollLineAnalysis,
    attendance: [
      { date: "2026-09-02", ordinary_hours: 8 },
      { date: "2026-09-03", causale: "Ferie" },
      { date: "2026-09-04", reason: "ROL" },
      { date: "2026-09-05", label: "Malattia" },
      { date: "2026-09-06", type: "Riposo compensativo" }
    ]
  });
  assert.equal(result.categories.find(item => item.category === "vacation").status, "present_both");
  assert.equal(result.categories.find(item => item.category === "paid_leave").status, "present_both");
  assert.equal(result.categories.find(item => item.category === "sickness").status, "present_both");
  assert.equal(result.categories.find(item => item.category === "compensatory_rest_not_worked").status, "attendance_causal_without_paid_line");
  assert.equal(result.safeguards.leaveTreatedAsWorkedTime, false);
  assert.equal(result.safeguards.absenceHoursCalculated, false);
});

test("keeps a payslip absence line visible when no matching attendance causal exists", () => {
  const payrollLineAnalysis = analyzePayrollLines([{ label: "Ferie godute" }]);
  const result = reconcileAbsenceEvidence({ payrollLineAnalysis, attendance: [{ date: "2026-09-02", ordinary_hours: 8 }] });
  assert.equal(result.categories[0].status, "paid_line_without_attendance_causal");
});
