import test from "node:test";
import assert from "node:assert/strict";
import { analyzePayrollLines } from "../src/core/payroll/payroll-line-classifier.mjs";
import { reconcileAbsenceEvidence, reconcileLeaveBalanceProgression } from "../src/core/payroll/payroll-absence-evidence.mjs";

test("classifies vacation, paid leave and sickness as distinct payroll causes", () => {
  const result = analyzePayrollLines([
    { label: "Ferie godute" },
    { label: "Permessi ROL" },
    { label: "Integrazione malattia" }
  ]);
  assert.deepEqual(result.lines.map(line => line.category), ["leave", "leave", "sickness"]);
  assert.deepEqual(result.lines.slice(0,2).map(line => line.leaveType), ["vacation", "paid_leave"]);
});

test("matches only explicit attendance causes and never treats worked hours as leave", () => {
  const payrollLineAnalysis = analyzePayrollLines([
    { label: "Ferie godute", quantity: "11", unit: "giorni", period: "mese", accrued: "24", used: "11", opening_balance: "3", closing_balance: "16" },
    { label: "Permessi ROL", quantity: "4,5", unit: "ore", accrued: "8", used: "4,5", closing_balance: "12,5" },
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
  assert.deepEqual(result.categories.find(item => item.category === "vacation").paidQuantities,
    [{ label: "Ferie godute", quantity: "11", unit: "giorni", period: "mese", yearToDate: null,
      accrued: "24", used: "11", openingBalance: "3", closingBalance: "16", balanceUnit: "giorni" }]);
  assert.deepEqual(result.categories.find(item => item.category === "paid_leave").paidQuantities,
    [{ label: "Permessi ROL", quantity: "4,5", unit: "ore", period: null, yearToDate: null,
      accrued: "8", used: "4,5", openingBalance: null, closingBalance: "12,5", balanceUnit: "ore" }]);
  assert.equal(result.leaveBalances.find(item => item.category === "vacation").hasExplicitClosingBalance, true);
  assert.equal(result.leaveBalances.find(item => item.category === "paid_leave").hasExplicitClosingBalance, true);
  assert.equal(result.categories.find(item => item.category === "sickness").status, "present_both");
  assert.equal(result.categories.find(item => item.category === "compensatory_rest_not_worked").status, "present_both");
  assert.equal(result.safeguards.leaveTreatedAsWorkedTime, false);
  assert.equal(result.safeguards.absenceHoursCalculated, false);
});

test("keeps a payslip absence line visible when no matching attendance causal exists", () => {
  const payrollLineAnalysis = analyzePayrollLines([{ label: "Ferie godute" }]);
  const result = reconcileAbsenceEvidence({ payrollLineAnalysis, attendance: [{ date: "2026-09-02", ordinary_hours: 8 }] });
  assert.equal(result.categories[0].status, "paid_line_without_attendance_causal");
});


test("matches explicit vacation and paid-leave causals from shift-order documents", () => {
  const payrollLineAnalysis = analyzePayrollLines([
    { label: "Ferie godute", competence: 657.21 },
    { label: "Permessi ROL" }
  ]);
  const vacationDates = [
    "2026-09-01",
    "2026-09-04", "2026-09-05", "2026-09-06", "2026-09-07",
    "2026-09-08", "2026-09-09",
    "2026-09-12", "2026-09-13", "2026-09-14", "2026-09-15"
  ];
  const result = reconcileAbsenceEvidence({
    payrollLineAnalysis,
    attendance: [],
    shifts: [
      ...vacationDates.map(date => ({ date, type: "ferie", hours: 0 })),
      { date: "2026-09-16", type: "turno", start_time: "22:00", end_time: "06:00", post: "Farmacia" },
      { date: "2026-09-17", type: "permesso", hours: 4 }
    ]
  });
  const vacation = result.categories.find(item => item.category === "vacation");
  const leave = result.categories.find(item => item.category === "paid_leave");
  assert.equal(vacation.status, "present_both");
  assert.equal(vacation.shiftRecordCount, 11);
  assert.deepEqual(vacation.shiftDates, vacationDates);
  assert.equal(leave.status, "present_both");
  assert.deepEqual(leave.shiftDates, ["2026-09-17"]);
  assert.equal(result.safeguards.leaveTreatedAsWorkedTime, false);
  assert.equal(result.safeguards.absenceHoursCalculated, false);
});


test("reconciles explicit leave balances across consecutive payslip months without inventing accruals", () => {
  const previousEvidence = { leaveBalances: [{ category: "vacation", entries: [
    { label: "Ferie", closingBalance: "16", openingBalance: "3", unit: "giorni", balanceUnit: "giorni" }
  ] }] };
  const currentEvidence = { leaveBalances: [{ category: "vacation", entries: [
    { label: "Ferie", closingBalance: "18", openingBalance: "16", unit: "giorni", balanceUnit: "giorni" }
  ] }] };
  const matched = reconcileLeaveBalanceProgression({
    previousCompetenceDate: "2026-09-01", currentCompetenceDate: "2026-10-01",
    previousEvidence, currentEvidence
  });
  assert.equal(matched.status, "matched");
  assert.equal(matched.comparisons[0].difference, 0);
  assert.equal(matched.safeguards.balanceCarriedForward, false);
  const mismatch = reconcileLeaveBalanceProgression({
    previousCompetenceDate: "2026-09-01", currentCompetenceDate: "2026-10-01",
    previousEvidence, currentEvidence: { leaveBalances: [{ category: "vacation", entries: [
      { label: "Ferie", closingBalance: "18", openingBalance: "15", unit: "giorni", balanceUnit: "giorni" }
    ] }] }
  });
  assert.equal(mismatch.status, "review");
  assert.equal(mismatch.comparisons[0].status, "balance_difference");
  const missing = reconcileLeaveBalanceProgression({
    previousCompetenceDate: "2026-09-01", currentCompetenceDate: "2026-10-01",
    previousEvidence, currentEvidence: { leaveBalances: [{ category: "vacation", entries: [
      { label: "Ferie", closingBalance: null, openingBalance: null, unit: "giorni", balanceUnit: "giorni" }
    ] }] }
  });
  assert.equal(missing.comparisons[0].status, "balance_not_explicit");
});


test("balance-only payroll rows inform leave balances without counting as paid leave causals", () => {
  const payrollLineAnalysis = analyzePayrollLines([
    { code: "leave_balance_vacation", label: "FERIE", accrued_quantity: "24", used_quantity: "2", opening_balance: "10", closing_balance: "32", balance_unit: "giorni" }
  ]);
  const result = reconcileAbsenceEvidence({
    payrollLineAnalysis,
    attendance: [],
    shifts: [{ date: "2026-10-03", type: "turno", sourceCausale: "Ferie" }]
  });
  const vacation = result.categories.find(item => item.category === "vacation");
  assert.equal(vacation.paidLineCount, 0);
  assert.equal(vacation.shiftRecordCount, 1);
  assert.equal(vacation.status, "attendance_causal_without_paid_line");
  assert.equal(vacation.paidQuantities[0].openingBalance, "10");
  assert.equal(vacation.paidQuantities[0].closingBalance, "32");
});

test("does not compare leave balances when the unit is not explicit", () => {
  const result = reconcileLeaveBalanceProgression({
    previousCompetenceDate: "2026-09-01",
    currentCompetenceDate: "2026-10-01",
    previousEvidence: { leaveBalances: [{ category: "vacation", entries: [{ closingBalance: "10", unit: null }] }] },
    currentEvidence: { leaveBalances: [{ category: "vacation", entries: [{ openingBalance: "10", unit: null }] }] }
  });
  assert.equal(result.status, "review");
  assert.equal(result.comparisons[0].status, "balance_unit_not_explicit");
});

test("scheduled weekly and compensatory rests without work do not create payroll discrepancies", () => {
  const result = reconcileAbsenceEvidence({
    payrollLineAnalysis: analyzePayrollLines([]),
    attendance: [],
    shifts: [
      {date:"2026-11-06",type:"riposo_compensativo",hours:0},
      {date:"2026-11-14",type:"riposo_compensativo",hours:0},
      {date:"2026-11-22",type:"riposo_compensativo",hours:0},
      {date:"2026-11-30",type:"riposo_compensativo",hours:0}
    ]
  });
  const rests = result.categories.find(item => item.category === "compensatory_rest_not_worked");
  assert.equal(rests.status, "informational");
  assert.equal(rests.evidenceStatus, "informational");
  assert.equal(rests.sourceEvidenceStatus, "attendance_causal_without_paid_line");
  assert.deepEqual(rests.shiftDates, ["2026-11-06","2026-11-14","2026-11-22","2026-11-30"]);
  assert.ok(["informational", "review"].includes(result.status));
});


test("classifica e confronta separatamente 104, parentale, congedo familiare e causali sindacali", () => {
  const payrollLineAnalysis = analyzePayrollLines([
    { label: "Indennità permessi Legge 104" },
    { label: "Indennità congedo parentale" },
    { label: "Permesso sindacale retribuito" },
    { label: "Congedo per gravi motivi familiari" }
  ]);
  assert.deepEqual(payrollLineAnalysis.lines.map(line => line.category), [
    "law_104_leave", "parental_leave", "union_leave_paid", "family_serious_leave_unpaid"
  ]);
  const result = reconcileAbsenceEvidence({
    payrollLineAnalysis,
    attendance: [],
    shifts: [
      { date: "2026-12-01", type: "permesso_104", sourceCausale: "Permesso Legge 104" },
      { date: "2026-12-02", type: "congedo_parentale", sourceCausale: "Congedo parentale" },
      { date: "2026-12-03", type: "permesso_sindacale_retribuito", sourceCausale: "Permesso sindacale retribuito" },
      { date: "2026-12-04", type: "congedo_gravi_motivi_familiari", sourceCausale: "Congedo per gravi motivi familiari" }
    ]
  });
  for (const category of ["law_104_leave", "parental_leave", "union_leave_paid", "family_serious_leave_unpaid"]) {
    assert.equal(result.categories.find(item => item.category === category).status, "present_both");
  }
  assert.equal(result.categories.find(item => item.category === "union_leave_unspecified").status, "no_explicit_evidence",
    "un permesso sindacale esplicitamente retribuito non deve generare una seconda anomalia generica");
  assert.equal(result.safeguards.leaveTreatedAsWorkedTime, false);
});


test("mantiene da verificare il permesso sindacale senza indicazione di retribuzione", () => {
  const result = analyzePayrollLines([{ label: "Permesso sindacale" }]);
  assert.equal(result.lines[0].category, "union_leave_unspecified");
  assert.equal(result.lines[0].leaveType, "union_unspecified");
});


test("il permesso sindacale senza specifica retribuzione resta da verificare nel Consulente", () => {
  const payrollLineAnalysis = analyzePayrollLines([{ label: "Permesso sindacale" }]);
  const result = reconcileAbsenceEvidence({
    payrollLineAnalysis,
    attendance: [],
    shifts: [{ date: "2026-12-05", type: "permesso_sindacale_da_verificare", sourceCausale: "Permesso sindacale" }]
  });
  const item = result.categories.find(category => category.category === "union_leave_unspecified");
  assert.equal(item.status, "present_both");
  assert.equal(result.safeguards.leaveTreatedAsWorkedTime, false);
});


test("non presume il trattamento economico di una voce generica congedo familiare", () => {
  const payrollLineAnalysis = analyzePayrollLines([{ label: "Congedo familiare" }]);
  assert.equal(payrollLineAnalysis.lines[0].category, "family_serious_leave_unspecified");
  const result = reconcileAbsenceEvidence({
    payrollLineAnalysis,
    attendance: [],
    shifts: [{ date: "2026-12-20", type: "congedo_familiare_da_verificare", sourceCausale: "Congedo familiare" }]
  });
  assert.equal(result.categories.find(item => item.category === "family_serious_leave_unspecified").status, "present_both");
});


test("non classifica un permesso sindacale non retribuito anche come retribuito", () => {
  const payrollLineAnalysis = analyzePayrollLines([{ label: "Permesso sindacale non retribuito" }]);
  assert.equal(payrollLineAnalysis.lines[0].category, "union_leave_unpaid");
  const result = reconcileAbsenceEvidence({
    payrollLineAnalysis,
    attendance: [],
    shifts: [{ date: "2026-12-06", type: "permesso_sindacale_non_retribuito", sourceCausale: "Permesso sindacale non retribuito" }]
  });
  assert.equal(result.categories.find(item => item.category === "union_leave_unpaid").status, "present_both");
  assert.equal(result.categories.find(item => item.category === "union_leave_paid").status, "no_explicit_evidence");
  assert.equal(result.categories.find(item => item.category === "union_leave_unspecified").status, "no_explicit_evidence");
  assert.ok(["informational", "review"].includes(result.status));
});
