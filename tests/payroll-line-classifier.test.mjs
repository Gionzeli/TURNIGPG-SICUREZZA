import test from "node:test";
import assert from "node:assert/strict";
import { analyzePayrollLines, classifyPayrollLine } from "../src/core/payroll/payroll-line-classifier.mjs";
import { reconcileAbsenceEvidence } from "../src/core/payroll/payroll-absence-evidence.mjs";

test("classifies common GPG variable and rest labels without calculating entitlement", () => {
  assert.equal(classifyPayrollLine({label:"Straordinario feriale 30%"}).category, "overtime");
  assert.equal(classifyPayrollLine({label:"Lavoro notturno"}).category, "night_work");
  assert.equal(classifyPayrollLine({label:"Riposo non goduto"}).category, "rest_not_enjoyed_unspecified");
  assert.equal(classifyPayrollLine({label:"RIPOSI NON GODUTI 40%"}).category, "rest_not_enjoyed_unspecified");
  assert.equal(classifyPayrollLine({label:"IND.LAV.DOMENICA"}).category, "sunday_work");
  assert.equal(classifyPayrollLine({label:"Riposo compensativo lavorato"}).category, "worked_compensatory_rest");
  assert.equal(classifyPayrollLine({label:"Riposo settimanale lavorato"}).category, "worked_weekly_rest");
  assert.equal(classifyPayrollLine({label:"Ferie godute"}).category, "leave");
});

test("recognizes the exact Securpol November 2026 payroll labels", () => {
  assert.equal(classifyPayrollLine({label:"RIPOSI NON GODUTI 40%"}).category, "rest_not_enjoyed_unspecified");
  assert.equal(classifyPayrollLine({label:"IND.LAV.NOTT. (SNPF)"}).category, "night_work");
  assert.equal(classifyPayrollLine({label:"IND.LAV.DOMENICA"}).category, "sunday_work");
  assert.equal(classifyPayrollLine({label:"Addizionale regionale"}).category, "regional_tax");
  assert.equal(classifyPayrollLine({label:"Addizionale comunale"}).category, "municipal_tax");
  assert.equal(classifyPayrollLine({label:"Paga base"}).category, "base_pay");
});

test("keeps unknown labels visible and reports them as unclassified", () => {
  const result = analyzePayrollLines([
    {id:"a",label:"Voce aziendale speciale",competence:12.5},
    {id:"b",label:"Addizionale regionale",withholding:7.2}
  ]);
  assert.equal(result.unclassifiedCount, 1);
  assert.equal(result.lines[0].category, "unclassified");
  assert.equal(result.lines[1].category, "regional_tax");
  assert.equal(result.lines[0].competence, 12.5);
});

test("does not classify a missing label", () => {
  assert.equal(classifyPayrollLine({}).category, "unclassified");
});

test("distinguishes vacation, paid leave and sickness without changing legacy leave category", () => {
  const result = analyzePayrollLines([
    { label: "Ferie godute" },
    { label: "Permessi ROL" },
    { label: "Integrazione malattia" }
  ]);
  assert.deepEqual(result.lines.map(line => line.category), ["leave", "leave", "sickness"]);
  assert.deepEqual(result.lines.map(line => line.leaveType || null), ["vacation", "paid_leave", null]);
});

test("matches only explicit absence causals and never treats ordinary hours as leave", () => {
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
  assert.equal(result.categories.find(item => item.category === "compensatory_rest_not_worked").status, "present_both");
  assert.equal(result.safeguards.leaveTreatedAsWorkedTime, false);
  assert.equal(result.safeguards.absenceHoursCalculated, false);
});

test("recognizes the local reader's FE, PE, ROL and MAL attendance codes", () => {
  const payrollLineAnalysis = analyzePayrollLines([
    { label: "Ferie godute" },
    { label: "Permessi ROL" },
    { label: "Integrazione malattia" }
  ]);
  const result = reconcileAbsenceEvidence({
    payrollLineAnalysis,
    attendance: [
      { date: "2026-09-02", ordinary_hours: null, ferie_hours: 8, codes: ["FE"] },
      { date: "2026-09-03", ordinary_hours: null, ferie_hours: null, codes: ["PE", "ROL"] },
      { date: "2026-09-04", ordinary_hours: null, ferie_hours: null, codes: ["MAL"] }
    ]
  });
  assert.equal(result.categories.find(item => item.category === "vacation").status, "present_both");
  assert.equal(result.categories.find(item => item.category === "paid_leave").status, "present_both");
  assert.equal(result.categories.find(item => item.category === "sickness").status, "present_both");
});

test("compares smonto and unworked rest labels with the explicit 6+1+1 rest cycle", () => {
  const payrollLineAnalysis = analyzePayrollLines([
    { label: "Smonto" },
    { label: "Riposo settimanale" },
    { label: "Riposo compensativo" }
  ]);
  const result = reconcileAbsenceEvidence({
    payrollLineAnalysis,
    shifts: [
      { date: "2026-09-10", type: "riposo", rest_role: "weekly_rest" },
      { date: "2026-09-11", type: "riposo", rest_role: "smonto" },
      { date: "2026-09-12", type: "riposo_compensativo", rest_role: "compensatory_rest" },
      { date: "2026-09-13", type: "riposo_lavorato", rest_role: "weekly_rest" }
    ]
  });
  assert.equal(result.categories.find(item => item.category === "smonto").status, "present_both");
  assert.equal(result.categories.find(item => item.category === "weekly_rest_not_worked").status, "present_both");
  assert.equal(result.categories.find(item => item.category === "compensatory_rest_not_worked").status, "present_both");
  assert.equal(result.categories.find(item => item.category === "weekly_rest_not_worked").shiftRecordCount, 1);
});


test("classifies COASCO figurative contribution separately from cash deductions", () => {
  const result = classifyPayrollLine({ label: "CONTRIBUTO COASCO (FIG.)" });
  assert.equal(result.category, "figurative_contribution");
});


test("classifies fifth-of-salary assignments and garnishments separately", () => {
  assert.equal(classifyPayrollLine({ label: "Cessione salari" }).category, "salary_assignment");
  assert.equal(classifyPayrollLine({ label: "Cessione del quinto" }).category, "salary_assignment");
  assert.equal(classifyPayrollLine({ label: "Pignoramento" }).category, "salary_assignment");
});
