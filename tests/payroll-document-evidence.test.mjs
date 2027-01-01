import test from "node:test";
import assert from "node:assert/strict";
import { reconcilePayrollLinesWithShiftEvidence } from "../src/core/payroll/payroll-shift-evidence.mjs";
import { reconcileAbsenceEvidence } from "../src/core/payroll/payroll-absence-evidence.mjs";

test("la verifica festivi conserva date dei turni e dettagli della voce del cedolino", () => {
  const result = reconcilePayrollLinesWithShiftEvidence({
    payrollLineAnalysis: { lines: [{
      code: "FEST01", label: "Lavoro festivo", category: "holiday_work",
      quantity: 8, unit: "ORE", competence: 24.5, source_page: 2, source_line: 14
    }] },
    time: { totals: { holidayMinutes: 0 }, days: [] }
  });
  const holiday = result.categories.find(item => item.category === "holiday_work");
  assert.equal(holiday.status, "paid_line_without_shift_evidence");
  assert.deepEqual(holiday.shiftDates, []);
  assert.equal(holiday.paidLines[0].code, "FEST01");
  assert.equal(holiday.paidLines[0].quantity, 8);
  assert.equal(holiday.paidLines[0].competence, 24.5);
  assert.equal(holiday.paidLines[0].sourcePage, 2);
});

test("la verifica festivi espone le date quando i turni contengono minuti festivi verificati", () => {
  const result = reconcilePayrollLinesWithShiftEvidence({
    payrollLineAnalysis: { lines: [] },
    time: { totals: { holidayMinutes: 480 }, days: [{ date: "2026-12-08", holidayMinutes: 480 }] }
  });
  const holiday = result.categories.find(item => item.category === "holiday_work");
  assert.equal(holiday.status, "shift_evidence_without_paid_line");
  assert.deepEqual(holiday.shiftDates, ["2026-12-08"]);
  assert.equal(holiday.shiftMinutes, 480);
});

test("le causali di assenza riportano date e righe originali disponibili", () => {
  const result = reconcileAbsenceEvidence({
    payrollLineAnalysis: { lines: [{
      code: "FE", label: "Ferie godute", category: "leave", leaveType: "vacation",
      quantity: 1, unit: "GG", competence: 59.75, source_page: 1
    }] },
    attendance: [{ date: "2026-12-03", causale: "FERIE", ferie_hours: 8 }],
    shifts: []
  });
  const vacation = result.categories.find(item => item.category === "vacation");
  assert.equal(vacation.status, "present_both");
  assert.equal(vacation.attendanceEvidence[0].date, "2026-12-03");
  assert.equal(vacation.paidLineEvidence[0].code, "FE");
  assert.equal(vacation.paidLineEvidence[0].sourcePage, 1);
});

test("una causale presente nello statino ma senza voce paga mostra la data di origine", () => {
  const result = reconcileAbsenceEvidence({
    payrollLineAnalysis: { lines: [] },
    attendance: [{ date: "2026-12-11", causale: "PERMESSO", paid_leave_hours: 2 }],
    shifts: []
  });
  const leave = result.categories.find(item => item.category === "paid_leave");
  assert.equal(leave.status, "attendance_causal_without_paid_line");
  assert.deepEqual(leave.attendanceDates, ["2026-12-11"]);
  assert.equal(leave.attendanceEvidence[0].label.includes("PERMESSO"), true);
});
