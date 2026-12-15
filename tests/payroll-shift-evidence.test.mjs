import test from "node:test";
import assert from "node:assert/strict";
import { reconcilePayrollLinesWithShiftEvidence } from "../src/core/payroll/payroll-shift-evidence.mjs";

test("matches paid night and Sunday labels with shift-derived time evidence", () => {
  const result = reconcilePayrollLinesWithShiftEvidence({
    payrollLineAnalysis: {lines:[
      {label:"Lavoro notturno",category:"night_work"},
      {label:"IND.LAV.DOMENICA",category:"sunday_work"}
    ]},
    time:{totals:{nightMinutes:360,sundayMinutes:120,holidayMinutes:0}},
    restCycle:{totals:{}}
  });
  assert.equal(result.categories.find(x=>x.category==="night_work").status,"present_both");
  assert.equal(result.categories.find(x=>x.category==="sunday_work").status,"present_both");
});

test("flags only presence differences and does not state a missing entitlement", () => {
  const result = reconcilePayrollLinesWithShiftEvidence({
    payrollLineAnalysis:{lines:[{label:"Straordinario",category:"overtime"}]},
    time:{totals:{nightMinutes:0,sundayMinutes:0,holidayMinutes:0}},
    restCycle:{totals:{weeklyRestWorkedDays:1,compensatoryRestWorkedDays:0}}
  });
  assert.equal(result.categories.find(x=>x.category==="worked_weekly_rest").status,"shift_evidence_without_paid_line");
  assert.equal(result.categories.find(x=>x.category==="night_work").status,"no_evidence");
  assert.match(result.note,/non dimostra da sola un errore/);
});

test("reports paid premium labels without matching imported shift evidence", () => {
  const result = reconcilePayrollLinesWithShiftEvidence({
    payrollLineAnalysis:{lines:[{label:"Indennità notturna",category:"night_work"}]},
    time:{totals:{nightMinutes:0,sundayMinutes:0,holidayMinutes:0}},
    restCycle:{totals:{weeklyRestWorkedDays:0,compensatoryRestWorkedDays:0}}
  });
  assert.equal(result.categories[0].status,"paid_line_without_shift_evidence");
});
