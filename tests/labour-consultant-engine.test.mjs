import test from "node:test";
import assert from "node:assert/strict";
import { buildLabourConsultantReport } from "../src/core/payroll/labour-consultant-engine.mjs";
import { makeSalaryComponent } from "../src/core/payroll/salary-reference.mjs";
import { calculateHv17MonthlyFixedEntitlement } from "../src/core/payroll/hv17-monthly-fixed-entitlement.mjs";

const archivedMonthlyFixedRule = { id: "HV17-ART113-RETRIBUZIONE-MENSILE", source: "Archivio HV17" };

const salary = makeSalaryComponent({
  id: "HV17-GPG-L4-BASE-TEST",
  ccnl: "HV17",
  section: "gpg",
  level: "4",
  code: "base_pay",
  amount: "1468,88",
  status: "source_verified",
  sourceType: "collective_agreement",
  effectiveFrom: "2026-01-01",
  evidence: "Fixture sintetica di test"
}).component;

test("unifies salary, shifts, attendance, payroll and meal voucher in one report", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-18",
    salaryComponents: [salary],
    scheduleSystem: "6+1+1",
    shifts: [{
      date: "2026-09-18",
      type: "turno_riposo",
      start_time: "06:00",
      end_time: "14:00",
      hours: 8,
      post: "Postazione test"
    }],
    attendance: [{ date: "2026-09-18", ordinary_hours: 8, overtime_hours: 0 }],
    parsedPayroll: {
      payroll_items: [
        { label: "TOTALE COMPETENZE", competence: 1000 },
        { label: "TOTALE TRATTENUTE", withholding: 200 },
        { label: "NETTO DEL MESE", competence: 800 },
        { label: "Arrotondamento", adjustment: 0 }
      ]
    }
  });

  assert.equal(report.schema, "turnigpg.labour-consultant-report.v1");
  assert.equal(report.salary.basePay, 1468.88);
  assert.equal(report.time.totals.workedMinutes, 480);
  assert.equal(report.attendance.status, "matched");
  assert.equal(report.payroll.reconciliation.arithmetic.status, "balanced");
  assert.equal(report.mealVouchers.count, 1);
  assert.equal(report.mealVouchers.total, 5.29);
  assert.equal(report.safeguards.readOnly, true);
  assert.equal(report.safeguards.automaticCorrection, false);
});

test("keeps unavailable contract amounts pending and does not calculate tax or premium money", () => {
  const report = buildLabourConsultantReport({
    section: "security",
    level: "4",
    competenceDate: "2026-09-18",
    shifts: [
      { date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00", hours: 8, post: "Postazione" },
      { date: "2026-09-19", type: "ferie", start_time: "08:00", end_time: "16:00", hours: 8, post: "Assenza" }
    ]
  });
  assert.equal(report.salary.basePay, null);
  assert.equal(report.salary.status, "incomplete");
  assert.equal(report.time.totals.workedMinutes, 480);
  assert.equal(report.time.totals.nightMinutes, 480);
  assert.equal(report.mealVouchers.count, 0);
  assert.equal(report.safeguards.unverifiedPremiumAmountsApplied, false);
  assert.equal(report.safeguards.taxWithholdingCalculated, false);
});

test("requires explicit employment profile and competence date", () => {
  assert.throws(() => buildLabourConsultantReport({ section: "gpg", level: "4" }), /competenceDate/);
});


test("uses seniority steps only when an explicit count is supplied", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-18",
    senioritySteps: 4
  });
  const steps = report.salary.components.find(item => item.code === "seniority_step");
  assert.equal(steps.amountCents, 8452);
  assert.equal(report.salary.reconciliation.items.find(item => item.code === "seniority_step").status, "not_provided");
  assert.equal(report.expectedVsPaid.items.some(item => item.code === "seniority_step"), false);
});


test("keeps observed scatti visible without inferring the employee's step count", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-01",
    parsedPayroll: { values: { paga_base: 1468.88, scatti: 84.52 } }
  });
  const steps = report.salary.reconciliation.items.find(item => item.code === "seniority_step");
  assert.equal(steps.observedMonthly, 84.52);
  assert.equal(steps.expectedMonthly, null);
  assert.equal(steps.status, "observed_only");
});

test("compares monthly base pay and seniority with the payslip salary box, not daily variable lines", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-01",
    senioritySteps: 4,
    parsedPayroll: {
      values: { paga_base: 1468.88, scatti: 84.52 },
      payroll_items: [
        { code: "Z00001", label: "Retribuzione", competence: 896.19 },
        { code: "Z00250", label: "Ferie godute", competence: 657.21 },
        { code: "Z40030", label: "Straordinario 30%", competence: 472.75 },
        { code: "000293", label: "IND.LAV.DOMENICA", competence: 11.36 },
        { code: "001367", label: "RIPOSI NON GODUTI 40%", competence: 167.29 },
        { label: "TOTALE COMPETENZE", competence: 2234.43 },
        { label: "TOTALE TRATTENUTE", withholding: 592 },
        { label: "Arrotondamento", adjustment: 0.57 },
        { label: "NETTO DEL MESE", competence: 1643 }
      ]
    }
  });
  assert.equal(report.salary.reconciliation.status, "matched");
  assert.deepEqual(report.salary.reconciliation.items.map(item => item.status), ["matched", "matched"]);
  assert.equal(report.salary.reconciliation.items[0].expectedMonthly, 1468.88);
  assert.equal(report.salary.reconciliation.items[1].expectedMonthly, 84.52);
  assert.equal(report.payroll.reconciliation.arithmetic.status, "balanced");
  assert.equal(report.payroll.reconciliation.totals.netPay, 1643);
  assert.equal(report.expectedVsPaid.items.some(item => item.code === "base_pay" || item.code === "seniority_step"), false);
});

test("compares calculated Sunday allowance from shifts with the payslip line", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-01",
    shifts: [{
      date: "2026-09-19",
      type: "turno",
      start_time: "22:00",
      end_time: "06:00",
      hours: 8,
      post: "Postazione test"
    }],
    parsedPayroll: {
      payroll_items: [
        { label: "Indennità lavoro domenicale", competence: 4.26 }
      ]
    }
  });
  const sunday = report.expectedVsPaid.items.find(item => item.code === "sunday_allowance");
  assert.equal(sunday.expected, 4.26);
  assert.equal(sunday.paid, 4.26);
  assert.equal(sunday.status, "matched");
});


test("classifies weekly rest, smonto and compensatory rest without merging them", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-18",
    scheduleSystem: "6+1+1",
    shifts: [
      { date: "2026-09-17", type: "turno", start_time: "06:00", end_time: "14:00" },
      { date: "2026-09-18", type: "riposo" },
      { date: "2026-09-19", type: "riposo_compensativo" },
      { date: "2026-09-20", type: "turno", start_time: "22:00", end_time: "06:00" },
      { date: "2026-09-21", type: "smonto" },
      { date: "2026-09-22", type: "riposo_compensativo_lavorato", start_time: "06:00", end_time: "14:00" }
    ]
  });
  assert.equal(report.restCycle.totals.weeklyRestDays, 1);
  assert.equal(report.restCycle.totals.unspecifiedRestDays, 0);
  assert.equal(report.restCycle.totals.smontoDays, 1);
  assert.equal(report.restCycle.totals.compensatoryRestDays, 2);
  assert.equal(report.restCycle.totals.compensatoryRestWorkedDays, 1);
  assert.equal(report.restCycle.days.find(x => x.date === "2026-09-21").rest_role, "smonto");
});

test("counts weekly and compensatory worked-rest hours separately and together in the consultant", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-12-01",
    shifts: [
      { date: "2026-12-05", type: "riposo_lavorato", start_time: "06:00", end_time: "18:00", hours: 12, post: "Servizio A" },
      { date: "2026-12-13", type: "riposo_compensativo_lavorato", start_time: "06:00", end_time: "14:00", hours: 8, post: "Servizio B" }
    ]
  });
  assert.equal(report.time.totals.workedMinutes, 1200);
  assert.equal(report.restCycle.totals.weeklyRestWorkedDays, 1);
  assert.equal(report.restCycle.totals.compensatoryRestWorkedDays, 1);
  assert.equal(report.payrollRestQuantityEvidence.explicitWorkedRestDays, 2);
});

test("counts split worked-rest segments as one calendar day in the consultant summary", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-10",
    shifts: [
      { date: "2026-09-10", type: "riposo_lavorato", start_time: "06:00", end_time: "14:00", post: "Varco A" },
      { date: "2026-09-10", type: "riposo_lavorato", start_time: "14:00", end_time: "18:00", post: "Varco B" }
    ]
  });
  assert.equal(report.restCycle.totals.weeklyRestDays, 1);
  assert.equal(report.restCycle.totals.weeklyRestWorkedDays, 1);
  assert.equal(report.workedWeeklyRest.lines.length, 1);
  assert.equal(report.payrollRestQuantityEvidence.explicitWorkedRestDays, 1);
});

test("reports explicit worked weekly rest as pending when recovery and daily rate are unavailable", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-18",
    shifts: [
      { date: "2026-09-17", type: "turno", start_time: "06:00", end_time: "14:00", post: "Varco" },
      { date: "2026-09-18", type: "riposo_lavorato", start_time: "06:00", end_time: "14:00", post: "Varco" }
    ]
  });
  assert.equal(report.workedWeeklyRest.lines.length, 1);
  assert.equal(report.workedWeeklyRest.lines[0].status, "pending_recovery");
  assert.equal(report.workedWeeklyRest.totalCents, 0);
});


test("includes a fully verified worked weekly-rest premium in due-versus-paid comparison", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-01",
    shifts: [{
      date: "2026-09-02",
      type: "riposo_lavorato",
      start_time: "06:00",
      end_time: "14:00",
      hours: 8,
      post: "Varco",
      recovery_date: "2026-09-09",
      daily_rate_cents: 6000
    }],
    parsedPayroll: {
      payroll_items: [{ label: "Maggiorazione riposo settimanale lavorato", competence: 18 }]
    }
  });
  assert.equal(report.workedWeeklyRest.total, 18);
  assert.equal(report.workedWeeklyRest.lines[0].ratePercent, 30);
  assert.match(report.workedWeeklyRest.lines[0].ruleId, /^HV17-ART73-RIPOSO-SETTIMANALE/);
  const comparison = report.expectedVsPaid.items.find(item => item.code === "worked_weekly_rest_premium");
  assert.equal(comparison.expected, 18);
  assert.equal(comparison.paid, 18);
  assert.equal(comparison.status, "matched");
});


test("consultant report preserves explicit compensatory-rest provenance from imported PDF", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-18",
    shifts: [
      { date: "2026-09-17", type: "turno", start_time: "22:00", end_time: "06:00", hours: 8 },
      { date: "2026-09-18", type: "riposo", rest_role: "compensatory_rest", cycle_basis: "explicit_pdf", hours: 0 }
    ]
  });
  const rest = report.restCycle.days.find(day => day.date === "2026-09-18");
  assert.equal(rest.rest_role, "compensatory_rest");
  assert.equal(rest.cycle_basis, "explicit_pdf");
  assert.equal(report.restCycle.totals.compensatoryRestDays, 1);
  assert.equal(report.restCycle.totals.smontoDays, 0);
});


test("fixed daytime risk allowance is reserved for thirteenth salary, not monthly expected pay", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-01",
    shifts: [{ date: "2026-09-18", type: "turno", start_time: "08:00", end_time: "16:00", is_piantonato: true }]
  });
  assert.equal(report.fixedAllowances.items.some(item => item.code === "risk_allowance_fixed_day"), true);
  assert.equal(report.expectedVsPaid.items.some(item => item.code === "risk_allowance_fixed_day"), false);
  assert.equal(report.fixedAllowances.items.find(item => item.code === "risk_allowance_fixed_day").amountCents, 65);
});

test("consultant report carries explicit road-transport night allowance into due-versus-paid", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-01",
    shifts: [{ date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00", is_road_transport: true }]
  });
  assert.equal(report.fixedAllowances.items.length, 1);
  assert.equal(report.fixedAllowances.items[0].code, "night_allowance_road");
  assert.equal(report.fixedAllowances.total, 5.61);
  const allowance = report.expectedVsPaid.items.find(item => item.code === "night_allowance_road");
  assert.ok(allowance);
  assert.equal(allowance.expected, 5.61);
  assert.equal(allowance.status, "missing_from_payslip");
});


test("cross-checks classified payslip premium labels against actual shift time", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-18",
    shifts: [{
      date: "2026-09-18",
      type: "turno",
      start_time: "22:00",
      end_time: "06:00",
      hours: 8,
      post: "Postazione test"
    }],
    parsedPayroll: {
      payroll_items: [
        { code: "N001", label: "Lavoro notturno", competence: 12.50 },
        { code: "D001", label: "IND.LAV.DOMENICA", competence: 5.68 }
      ]
    }
  });
  const night = report.payrollShiftEvidence.categories.find(item => item.category === "night_work");
  const sunday = report.payrollShiftEvidence.categories.find(item => item.category === "sunday_work");
  assert.equal(night.status, "present_both");
  assert.equal(night.shiftEvidence, 480);
  assert.equal(sunday.status, "paid_line_without_shift_evidence");
  assert.equal(report.payrollAbsenceEvidence.schema, "turnigpg.payroll-absence-evidence.v2");
  assert.equal(report.payrollAbsenceEvidence.safeguards.leaveTreatedAsWorkedTime, false);
  assert.match(report.payrollShiftEvidence.note, /non dimostra da sola un errore/);
});

test("uses attendance rows embedded by the local payroll reader when no separate attendance is passed", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-01",
    shifts: [{ date: "2026-09-02", type: "turno", hours: 8, start_time: "06:00", end_time: "14:00", post: "Varco" }],
    parsedPayroll: {
      attendance: {
        period: "SETTEMBRE 2026",
        days: [
          { date: "2026-09-02", ordinary_hours: 8, overtime_hours: null, ferie_hours: null, codes: [] },
          { date: "2026-09-03", ordinary_hours: null, overtime_hours: null, ferie_hours: 8, codes: ["FE"] }
        ]
      },
      payroll_items: [{ label: "Ferie godute", competence: 8 }]
    }
  });
  assert.equal(report.attendance.status, "matched");
  assert.equal(report.payrollAbsenceEvidence.categories.find(item => item.category === "vacation").status, "present_both");
});


test("calculates GPG 6+1+1 daily overtime candidates above the verified 7h15 limit", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-18", scheduleSystem: "6+1+1",
    shifts: [{ date: "2026-09-18", type: "turno", start_time: "06:00", end_time: "14:00", hours: 8, post: "Postazione" }]
  });
  assert.equal(report.overtime.status, "analysis_only");
  assert.equal(report.overtime.dailyLimitMinutes, 435);
  assert.equal(report.overtime.totalCandidateMinutes, 45);
  assert.equal(report.payrollQuantityEvidence.shiftCandidateHours, 0.75);
  assert.match(report.overtime.note, /autorizzazione/);
});

test("flags a difference between shift-derived overtime candidates and equal payslip/attendance quantities", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-18",
    scheduleSystem: "6+1+1",
    shifts: [
      { date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00", hours: 8, post: "Postazione" }
    ],
    parsedPayroll: {
      attendance: { totals: { straordinario: 1.5 }, days: [] },
      payroll_items: [
        { label: "Straordinario 30%", quantity: "1,50000", unit: "ORE", competence: 17.51 },
        { label: "TOTALE COMPETENZE", competence: 1000 },
        { label: "TOTALE TRATTENUTE", withholding: 200 },
        { label: "NETTO DEL MESE", competence: 800 }
      ]
    }
  });
  assert.equal(report.payrollQuantityEvidence.status, "review");
  assert.equal(report.payrollQuantityEvidence.shiftCandidateHours, 0.75);
  assert.equal(report.payrollQuantityEvidence.payslipOvertimeHours, 1.5);
  assert.equal(report.payrollQuantityEvidence.attendanceOvertimeHours, 1.5);
  assert.equal(report.payrollQuantityEvidence.differences.shiftVsPayslipMinutes, -45);
  assert.equal(report.payrollQuantityEvidence.differences.payslipVsAttendanceMinutes, 0);
  assert.equal(report.alerts.some(alert => /quantità di straordinario del cedolino\/statino non coincidono/i.test(alert)), true);
});


test("keeps aggregated non-goduti quantity informational when dates cannot be attributed", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-30",
    scheduleSystem: "6+1+1",
    shifts: [
      { date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00", hours: 8, post: "Psichiatria" },
      { date: "2026-09-19", type: "riposo_compensativo", hours: 0, post: "" },
      { date: "2026-09-26", type: "turno", start_time: "22:00", end_time: "08:00", hours: 10, post: "Farmacia" },
      { date: "2026-09-27", type: "riposo_compensativo", hours: 0, post: "" }
    ],
    parsedPayroll: {
      payroll_items: [
        { label: "RIPOSI NON GODUTI 40%", quantity: "2,00000", unit: "GG", competence: 167.29 },
        { label: "TOTALE COMPETENZE", competence: 1000 },
        { label: "TOTALE TRATTENUTE", withholding: 200 },
        { label: "NETTO DEL MESE", competence: 800 }
      ]
    }
  });
  assert.equal(report.payrollRestQuantityEvidence.status, "attribution_unavailable");
  assert.equal(report.payrollRestQuantityEvidence.paidDays, 2);
  assert.deepEqual(report.payrollRestQuantityEvidence.explicitWorkedRestDates, []);
  assert.equal(report.alerts.some(alert => /riposi non goduti/.test(alert)), false);
});


test("keeps a normal PDF shift separate from a user-confirmed worked weekly-rest context", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-11-01",
    shifts: [
      { date: "2026-11-13", type: "turno", start_time: "22:00", end_time: "06:00", hours: 8,
        post: "Postazione", rest_role: "weekly_rest", rest_worked: true, cycle_basis: "user_confirmed" },
      { date: "2026-11-14", type: "riposo_compensativo", hours: 0 }
    ]
  });
  const day13 = report.restCycle.days.find(x => x.date === "2026-11-13");
  const day14 = report.restCycle.days.find(x => x.date === "2026-11-14");
  assert.equal(day13.type, "turno");
  assert.equal(day13.rest_role, "weekly_rest");
  assert.equal(report.restCycle.rule.includes("mattina = riposo settimanale, notte = smonto"), true);
  assert.equal(day13.rest_worked, true);
  assert.equal(day14.type, "riposo_compensativo");
  assert.equal(day14.rest_role, "compensatory_rest");
  assert.equal(report.restCycle.totals.weeklyRestWorkedDays, 1);
  assert.equal(report.restCycle.totals.compensatoryRestDays, 1);
  assert.equal(report.workedWeeklyRest.lines[0].recoveryDate, "2026-11-14");
  assert.equal(report.workedWeeklyRest.lines[0].status, "pending_daily_rate");
  assert.equal(report.payrollRestQuantityEvidence.explicitWorkedRestDates[0], "2026-11-13");
});


test("integrates Securpol September withholding classification through the consultant report", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-01",
    parsedPayroll: {
      payroll_items: [
        { code: "001226", label: "Buoni pasto CIT BARI BAT", withholding: 68.77 },
        { code: "004101", label: "CONTRIBUTO COASCO (FIG.)", withholding: 1468.88 },
        { code: "400033", label: "Cessione salari", withholding: 64.00 },
        { code: "ZP9960", label: "Arrotond. mese pr.", withholding: 0.71 },
        { code: "ZPS000", label: "Trattenuta sindacale", withholding: 14.69 },
        { code: "Z00000", label: "Contributo IVS", withholding: 205.31 },
        { code: "Z00055", label: "FIS D.Lgs.148/2015 oltre 15dip", withholding: 5.96 },
        { code: "Z00071", label: "Contributo CIGS", withholding: 6.71 },
        { code: "000097", label: "CONTR COASCO", withholding: 1.47 },
        { code: "F03020", label: "Ritenute IRPEF", withholding: 235.71 },
        { code: "F03326", label: "Imposta sostitutiva L.199/25 c10", withholding: 3.39 },
        { code: "F09110", label: "Addizionale regionale", withholding: 33.75 },
        { code: "F09130", label: "Addizionale comunale", withholding: 13.54 },
        { code: "F09140", label: "Acconto addizionale comunale", withholding: 6.76 },
        { label: "TOTALE COMPETENZE", competence: 2234.43 },
        { label: "TOTALE TRATTENUTE", withholding: 592.00 },
        { label: "ARROTONDAMENTO", adjustment: 0.57 },
        { label: "NETTO DEL MESE", competence: 1643.00 }
      ]
    }
  });

  assert.equal(report.taxes.totalClassified, 592.00);
  assert.equal(report.taxes.officialTotal, 592.00);
  assert.equal(report.taxes.differenceFromOfficial, 0);
  assert.equal(report.taxes.reconciliationStatus, "matched");
  assert.equal(report.taxes.prior_month_rounding.total, 0.71);
  assert.deepEqual(report.taxes.nonCashItems.map(item => item.amount), [68.77, 1468.88]);
  assert.equal(report.payroll.reconciliation.arithmetic.status, "balanced");
  assert.equal(report.payroll.reconciliation.totals.rounding, 0.57);
});


test("integrates Securpol September vacation dates from service orders into consultant absence review", () => {
  const vacationDates = [
    "2026-09-01",
    "2026-09-04", "2026-09-05", "2026-09-06", "2026-09-07",
    "2026-09-08", "2026-09-09",
    "2026-09-12", "2026-09-13", "2026-09-14", "2026-09-15"
  ];
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-30",
    shifts: vacationDates.map(date => ({ date, type: "ferie", hours: 0 })),
    parsedPayroll: {
      payroll_items: [{ label: "Ferie godute 11 GG", competence: 657.21 }]
    }
  });
  const vacation = report.payrollAbsenceEvidence.categories.find(item => item.category === "vacation");
  assert.equal(vacation.status, "present_both");
  assert.equal(vacation.shiftRecordCount, 11);
  assert.deepEqual(vacation.shiftDates, vacationDates);
  assert.equal(report.payrollAbsenceEvidence.safeguards.leaveTreatedAsWorkedTime, false);
  assert.equal(report.payrollAbsenceEvidence.safeguards.absenceHoursCalculated, false);
});


test("consultant report uses the same generic-rest rule after night and morning shifts", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-12",
    shifts: [
      { date: "2026-09-10", type: "turno", start_time: "22:00", end_time: "06:00", post: "Postazione notte" },
      { date: "2026-09-11", type: "riposo", label: "TURNO DI RIPOSO", cycle_basis: "explicit_pdf" },
      { date: "2026-09-12", type: "turno", start_time: "06:00", end_time: "14:00", post: "Postazione mattina" },
      { date: "2026-09-13", type: "riposo", label: "TURNO DI RIPOSO", cycle_basis: "explicit_pdf" }
    ]
  });
  assert.equal(report.restCycle.days[1].rest_role, "smonto");
  assert.equal(report.restCycle.days[3].rest_role, "weekly_rest");
  assert.equal(report.restCycle.totals.smontoDays, 1);
  assert.equal(report.restCycle.totals.weeklyRestDays, 1);
  assert.equal(report.restCycle.totals.unspecifiedRestDays, 0);
});


test("reconstructs the 6+1+1 cycle after compensatory rest and recognizes the worked weekly rest", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-30",
    scheduleSystem: "6+1+1",
    shifts: [
      { date: "2026-09-02", type: "riposo", label: "TURNO DI RIPOSO", rest_role: "weekly_rest", cycle_basis: "user_confirmed" },
      { date: "2026-09-03", type: "riposo_compensativo", label: "RIPOSO COMPENSATIVO (6+1+1)" },
      { date: "2026-09-10", type: "riposo", label: "TURNO DI RIPOSO", rest_role: "weekly_rest", cycle_basis: "user_confirmed" },
      { date: "2026-09-11", type: "riposo_compensativo", label: "RIPOSO COMPENSATIVO (6+1+1)" },
      { date: "2026-09-16", type: "turno", start_time: "22:00", end_time: "06:00", post: "Postazione" },
      { date: "2026-09-17", type: "turno", start_time: "18:00", end_time: "06:00", post: "PS Varco Viale Ennio" },
      { date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00", post: "Psichiatria universitaria" },
      { date: "2026-09-19", type: "riposo_compensativo", label: "RIPOSO COMPENSATIVO (6+1+1)" },
      { date: "2026-09-20", type: "turno", start_time: "06:00", end_time: "14:00", post: "Pronto Soccorso Area Verde" },
      { date: "2026-09-21", type: "turno", start_time: "06:00", end_time: "14:00", post: "Ingresso Varco Via Storelli" },
      { date: "2026-09-21", type: "turno", start_time: "14:00", end_time: "18:00", post: "Pronto Soccorso Oculistico" },
      { date: "2026-09-22", type: "turno", start_time: "14:00", end_time: "22:00", post: "Psichiatria universitaria" },
      { date: "2026-09-23", type: "turno", start_time: "14:00", end_time: "22:00", post: "Pronto Soccorso Triage" },
      { date: "2026-09-24", type: "turno", start_time: "18:00", end_time: "06:00", post: "Postazione" },
      { date: "2026-09-25", type: "turno", start_time: "18:00", end_time: "22:00", post: "Pronto Soccorso Triage" },
      { date: "2026-09-25", type: "turno", start_time: "22:00", end_time: "06:00", post: "PS Varco Viale Ennio" },
      { date: "2026-09-26", type: "turno", start_time: "22:00", end_time: "08:00", post: "U.O. Farmacia" },
      { date: "2026-09-27", type: "riposo_compensativo", label: "RIPOSO COMPENSATIVO (6+1+1)" },
      { date: "2026-09-28", type: "turno", start_time: "06:00", end_time: "14:00", post: "Pronto Soccorso Oculistico" },
      { date: "2026-09-28", type: "turno", start_time: "14:00", end_time: "18:00", post: "PS Varco Viale Ennio" },
      { date: "2026-09-29", type: "turno", start_time: "06:00", end_time: "18:00", post: "Pronto Soccorso Oculistico" },
      { date: "2026-09-30", type: "turno", start_time: "06:00", end_time: "14:00", post: "Pronto Soccorso Triage" },
      { date: "2026-09-30", type: "turno", start_time: "14:00", end_time: "18:00", post: "U.O. Psichiatria universitaria" }
    ],
    parsedPayroll: {
      payroll_items: [
        { code: "001367", label: "RIPOSI NON GODUTI 40%", quantity: "2,00000", unit: "GG", competence: 167.29 }
      ]
    }
  });
  assert.equal(report.restCycle.totals.weeklyRestDays, 3);
  assert.equal(report.restCycle.totals.compensatoryRestDays, 4);
  assert.equal(report.restCycle.totals.smontoDays, 0);
  assert.equal(report.restCycle.totals.unspecifiedRestDays, 0);
  assert.equal(report.restCycle.totals.weeklyRestWorkedDays, 1);
  assert.equal(report.restCycle.totals.compensatoryRestWorkedDays, 0);
  assert.equal(report.payrollRestQuantityEvidence.status, "quantity_difference");
  assert.equal(report.payrollRestQuantityEvidence.paidDays, 2);
  assert.equal(report.payrollRestQuantityEvidence.explicitWorkedRestDays, 1);
  assert.equal(report.payrollRestQuantityEvidence.differenceDays, 1);
  assert.equal(report.payrollRestQuantityEvidence.paidDaysAttribution, "not_inferred_from_payslip_line");
});

test("consultant report routes explicit premium intervals through the exclusive HV17 allocator", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-20",
    shifts: [
      { date: "2026-09-20", type: "turno", start_time: "06:00", end_time: "14:00", post: "Postazione domenicale" }
    ],
    premiumAllocations: [
      { segmentId: "shift-0-0", category: "overtime_weekly_rest", startMinute: 360, endMinute: 420 },
      { segmentId: "shift-0-0", category: "overtime_holiday", startMinute: 420, endMinute: 480 }
    ]
  });
  assert.equal(report.premiumAllocation.status, "calculated_with_explicit_intervals");
  assert.equal(report.premiumAllocation.premiumMinutes.overtime_weekly_rest, 60);
  assert.equal(report.premiumAllocation.premiumMinutes.overtime_holiday, 60);
  assert.equal(report.premiumAllocation.allocatedPremiumMinutes, 120);
  assert.equal(report.premiumAllocation.sunday.minutes, 480);
  assert.equal(report.premiumAllocation.sunday.amountCents, 568);
  assert.equal(report.premiumAllocation.sunday.cumulationStatus, "pending_contractual_cumulation_review");
  assert.ok(report.alerts.some(x => x.includes("cumulo contrattuale")));
});

test("consultant report rejects overlapping percentage-premium minutes", () => {
  assert.throws(() => buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-20",
    shifts: [
      { date: "2026-09-20", type: "turno", start_time: "06:00", end_time: "14:00", post: "Postazione domenicale" }
    ],
    premiumAllocations: [
      { segmentId: "shift-0-0", category: "overtime_weekly_rest", startMinute: 360, endMinute: 450 },
      { segmentId: "shift-0-0", category: "overtime_holiday", startMinute: 420, endMinute: 480 }
    ]
  }), /same minutes/);
});

test("consultant report clearly marks percentage premiums pending without explicit interval allocation", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-20",
    shifts: [{ date: "2026-09-20", type: "turno", start_time: "06:00", end_time: "14:00", post: "Postazione domenicale" }]
  });
  assert.equal(report.premiumAllocation.status, "awaiting_explicit_allocation");
  assert.equal(report.premiumAllocation.allocatedPremiumMinutes, 0);
  assert.ok(report.alerts.some(x => x.includes("manca l’attribuzione esplicita")));
});

test("consultant allocates Sunday allowance only to the Sunday portion of an overnight shift", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-19",
    shifts: [{ date: "2026-09-19", type: "turno", start_time: "22:00", end_time: "06:00", post: "Postazione notte" }]
  });
  assert.equal(report.time.totals.workedMinutes, 480);
  assert.equal(report.time.totals.sundayMinutes, 360);
  assert.equal(report.premiumAllocation.sunday.minutes, 360);
  assert.equal(report.premiumAllocation.sunday.amountCents, 426);
  assert.equal(report.premiumAllocation.status, "awaiting_explicit_allocation");
});

test("user-confirmed generic riposo with recorded hours is treated as worked service", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-18",
    shifts: [{
      date: "2026-09-18", type: "riposo", rest_role: "weekly_rest",
      rest_worked: true, cycle_basis: "user_confirmed",
      start_time: "06:00", end_time: "14:00", hours: 8, post: "Varco A"
    }]
  });
  assert.equal(report.time.totals.workedMinutes, 480);
  assert.equal(report.mealVouchers.count, 1);
});


test("includes month-to-month leave balance comparison when previous consultant report is supplied", () => {
  const previousReport = {
    generatedFor: { competenceDate: "2026-09-01" },
    payrollAbsenceEvidence: { leaveBalances: [{ category: "vacation", entries: [
      { label: "Ferie", closingBalance: "16", openingBalance: "3", unit: "giorni", balanceUnit: "giorni" }
    ] }] }
  };
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-10-01",
    previousReport,
    parsedPayroll: {
      payroll_items: [{
        label: "Ferie",
        quantity: "2",
        unit: "giorni",
        opening_balance: "16",
        closing_balance: "18",
        balance_unit: "giorni"
      }]
    }
  });
  assert.equal(report.payrollAbsenceProgression.status, "matched");
  assert.equal(report.payrollAbsenceProgression.comparisons[0].difference, 0);
});

test("does not fabricate monthly leave progression when previous report is absent", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-10-01"
  });
  assert.equal(report.payrollAbsenceProgression, null);
});


test("merges explicit weekly-rest records with all inferred worked-rest dates", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-01",
    shifts: [
      { date: "2026-09-02", type: "riposo_lavorato", start_time: "06:00", end_time: "14:00" },
      { date: "2026-09-03", type: "riposo_lavorato", start_time: "06:00", end_time: "14:00", recovery_date: "2026-09-10", daily_rate_cents: 6000 }
    ],
    workedRestRecords: [{
      workedDate: "2026-09-02", restRole: "weekly_rest", worked: true,
      recoveryDate: "2026-09-09", dailyRateCents: 6000
    }]
  });
  assert.equal(report.workedWeeklyRest.lines.length, 2);
  assert.deepEqual(report.workedWeeklyRest.lines.map(line => line.status), ["calculated", "calculated"]);
});

test("does not discard conflicting recovery dates across split segments of one worked rest day", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-01",
    shifts: [
      { date: "2026-09-02", type: "riposo_lavorato", start_time: "06:00", end_time: "14:00", recovery_date: "2026-09-09", daily_rate_cents: 6000 },
      { date: "2026-09-02", type: "riposo_lavorato", start_time: "14:00", end_time: "18:00", recovery_date: "2026-09-10", daily_rate_cents: 6000 }
    ]
  });
  assert.equal(report.workedWeeklyRest.lines.length, 1);
  assert.equal(report.workedWeeklyRest.lines[0].status, "pending_recovery");
  assert.equal(report.workedWeeklyRest.totalCents, 0);
});


test("exposes one consolidated economic reconciliation without merging source evidence", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-01",
    shifts: [{ date: "2026-09-01", type: "turno", start_time: "22:00", end_time: "06:00", post: "Varco" }],
    parsedPayroll: { payroll_items: [{ label: "TOTALE COMPETENZE", competence: 1000 }, { label: "TOTALE TRATTENUTE", withholding: 200 }, { label: "NETTO DEL MESE", competence: 800 }] }
  });
  const overview = report.reconciliationOverview;
  assert.equal(overview.schema, "turnigpg.economic-reconciliation-overview.v1");
  assert.ok(overview.checks.some(item => item.id === "attendance"));
  assert.ok(overview.checks.some(item => item.id === "payslip_arithmetic"));
  assert.ok(overview.checks.some(item => item.id === "verified_expected_items"));
  assert.ok(overview.checks.some(item => item.id === "overtime_quantity"));
  assert.equal(overview.safeguards.missingDataTreatedAsZero, false);
  assert.equal(overview.safeguards.duplicateQuantitiesSummedAcrossSources, false);
  assert.equal(typeof overview.status, "string");
});

test("keeps the consolidated audit incomplete when the source documents are absent", () => {
  const report = buildLabourConsultantReport({ section: "gpg", level: "4", competenceDate: "2026-09-01" });
  assert.equal(report.reconciliationOverview.status, "incomplete");
  assert.equal(report.reconciliationOverview.safeguards.monetaryDifferenceClaimedOnlyWithVerifiedExpectedAmount, true);
});


test("Sunday allowance is not calculated outside the dated HV17 rule validity", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2027-01-01",
    analysisAsOfDate: "2027-01-04",
    analysisAsOfTime: "2027-01-04T12:00:00",
    shifts: [{ date: "2027-01-03", type: "turno", start_time: "06:00", end_time: "14:00", post: "Postazione domenicale" }]
  });
  assert.equal(report.premiumAllocation.sunday.minutes, 480);
  assert.equal(report.premiumAllocation.sunday.amountCents, null);
  assert.equal(report.premiumAllocation.sunday.status, "pending_verified_rate");
  assert.ok(report.alerts.some(message => message.includes("tariffa contrattuale verificata")));
});


test("marks the consolidated audit incomplete when the official withholding total is missing", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-01",
    parsedPayroll: {
      payroll_items: [{ code: "Z00000", label: "Contributo IVS", withholding: 100 }]
    }
  });
  assert.equal(report.taxes.reconciliationStatus, "official_total_missing");
  assert.equal(report.reconciliationOverview.status, "incomplete");
  assert.ok(report.alerts.some(message => /controllo delle trattenute è incompleto/.test(message)));
});

test("integrates G4 service orders, attendance and payslip rows keeping overnight hours on start date", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-11-16",
    scheduleSystem: "6+1+1",
    shifts: [
      {date:"2026-11-16",type:"turno",start_time:"08:00",end_time:"16:00",post:"Ginecologia Ostetricia"},
      {date:"2026-11-17",type:"turno",start_time:"06:00",end_time:"14:00",post:"Padiglione Oculistico"},
      {date:"2026-11-18",type:"turno",start_time:"14:00",end_time:"22:00",post:"Psichiatria"},
      {date:"2026-11-19",type:"turno",start_time:"22:00",end_time:"06:00",post:"Neuropsichiatria Infantile"}
    ],
    attendance: [
      {date:"2026-11-16",ordinary_hours:8,overtime_hours:0},
      {date:"2026-11-17",ordinary_hours:8,overtime_hours:0},
      {date:"2026-11-18",ordinary_hours:8,overtime_hours:0},
      {date:"2026-11-19",ordinary_hours:8,overtime_hours:0}
    ],
    parsedPayroll: {
      profile: {company:"G4 VIGILANZA",cnel:"HV17",level:"4"},
      payroll_items: [
        {code:"8016",label:"STRAOR. DOMEN./FEST. 50%",quantity:"4,00",unit:"ORE",competence:44.96},
        {code:"8019",label:"LAV. STRAORD. NOTT.35%",quantity:"8,00",unit:"ORE",competence:80.93},
        {label:"TOTALE LORDO",competence:1593.38},
        {label:"TOTALE TRATTENUTE",withholding:211.38},
        {label:"NETTO BUSTA ATTUALE",competence:1382},
        {label:"ARROTONDAMENTO",adjustment:0}
      ]
    }
  });
  assert.equal(report.attendance.days.find(day=>day.date==="2026-11-16").status,"matched");
  assert.equal(report.attendance.days.find(day=>day.date==="2026-11-19").status,"matched");
  assert.equal(report.attendance.days.some(day=>day.date==="2026-11-20"),false);
  assert.equal(report.attendance.overnightSplitCount,0);
  assert.equal(report.attendance.overnightReviewDayCount,0);
  assert.ok(report.payroll.lines.some(line=>line.code==="8016" && line.quantity==="4,00"));
  assert.ok(report.payroll.lines.some(line=>line.code==="8019" && line.quantity==="8,00"));
  assert.equal(report.safeguards.automaticCorrection,false);
});


test("integrates confirmed meal voucher amount into due-versus-paid report", () => {
  const dates = [
    "2026-09-01","2026-09-02","2026-09-03","2026-09-04","2026-09-05",
    "2026-09-06","2026-09-07","2026-09-08","2026-09-09","2026-09-10",
    "2026-09-11","2026-09-12","2026-09-13"
  ];
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-01",
    shifts: dates.map(date => ({
      date, type: "turno", start_time: "06:00", end_time: "14:00",
      hours: 8, post: "Postazione di servizio"
    })),
    parsedPayroll: {
      payroll_items: [{
        code: "001226",
        label: "Buoni pasto CIT BARI BAT",
        benefit: 68.77
      }]
    }
  });
  assert.equal(report.mealVouchers.count, 13);
  assert.equal(report.mealVouchers.total, 68.77);
  const voucher = report.expectedVsPaid.items.find(item => item.code === "meal_voucher");
  assert.ok(voucher);
  assert.equal(voucher.expected, 68.77);
  assert.equal(voucher.paid, 68.77);
  assert.equal(voucher.status, "matched");
  assert.equal(voucher.paidField, "benefit");
});


test("does not present full monthly fixed pay plus shift allowances as gross already accrued", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-18",
    salaryComponents: [salary],
    shifts: [{
      date: "2026-09-18",
      type: "turno",
      start_time: "06:00",
      end_time: "14:00",
      hours: 8,
      post: "Postazione test"
    }]
  });
  assert.equal(report.provisional.status, "incomplete");
  assert.equal(report.provisional.grossKnown, null);
  assert.equal(report.provisional.fixedMonthly, 1468.88);
  assert.equal(report.provisional.calculatedVariable, null);
  assert.match(report.provisional.note, /Non sommare questi valori/);
});


test("progressive variable pay excludes shifts scheduled after the last verified worked day", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-30",
    shifts: [
      { date: "2026-09-06", type: "turno", start_time: "06:00", end_time: "14:00", hours: 8, post: "Domenica già lavorata" },
      { date: "2026-09-20", type: "turno", start_time: "06:00", end_time: "14:00", hours: 8, post: "Domenica futura in calendario" }
    ],
    parsedPayroll: {
      attendance: {
        period: "SETTEMBRE 2026",
        contractedMonthlyHours: 8,
        days: Array.from({ length: 30 }, (_, index) => {
          const date = "2026-09-" + String(index + 1).padStart(2, "0");
          return date === "2026-09-06"
            ? { date, ordinary_hours: 8, overtime_hours: 0, codes: [], status: "presenza registrata" }
            : { date, ordinary_hours: 0, overtime_hours: 0, codes: ["RIPOSO"], status: "riposo registrato" };
        })
      },
      payroll_items: []
    }
  });
  assert.equal(report.provisional.fixedAccrualToDate.asOfDate, "2026-09-06");
  assert.equal(report.provisional.fixedAccrualToDate.status, "calculated");
  assert.equal(report.provisional.fixedAccrualToDate.accruedFixed, 338.97);
  assert.equal(report.provisional.calculatedVariable, 5.68);
  assert.equal(report.provisional.grossKnown, null);
});

test("counts the Sunday allowance only once in calculated variable amounts", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-20",
    shifts: [{
      date: "2026-09-20",
      type: "turno",
      start_time: "06:00",
      end_time: "14:00",
      hours: 8,
      post: "Postazione domenicale"
    }]
  });
  assert.equal(report.fixedAllowances.total, 5.68);
  assert.equal(report.premiumAllocation.sunday.amountCents, 568);
  assert.equal(report.provisional.calculatedVariable, null);
  assert.equal(report.expectedVsPaid.items.filter(item => item.code === "sunday_allowance").length, 1);
});

test("exposes HV17 article 115 daily and hourly base-pay quotients separately from accrued pay", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-18",
    salaryComponents: [salary]
  });
  assert.equal(report.salary.basePay, 1468.88);
  assert.equal(report.salary.dailyDivisor, 26);
  assert.equal(report.salary.hourlyDivisor, 173);
  assert.equal(report.salary.dailyBaseRate, 56.50);
  assert.equal(report.salary.hourlyBaseRate, 8.49);
  assert.equal(report.provisional.grossKnown, null);
});

function fullMonthRegister(year, month, dayCount, overrides = {}) {
  const days = Array.from({ length: dayCount }, (_, index) => {
    const date = year + "-" + String(month).padStart(2, "0") + "-" + String(index + 1).padStart(2, "0");
    return { date, ordinary_hours: 0, codes: [], ...(overrides[date] || {}) };
  });
  return { coverageComplete: true, coveragePeriod: year + "-" + String(month).padStart(2, "0"), days };
}

test("HV17 art. 113 calculates fixed monthly entitlement only from complete month evidence", () => {
  const full = calculateHv17MonthlyFixedEntitlement({
    monthlyFixedCents: 152888, competenceDate: "2026-12-01",
    attendance: fullMonthRegister(2026, 12, 31), archivedRule: archivedMonthlyFixedRule
  });
  assert.equal(full.status, "calculated");
  assert.equal(full.fixedEntitlement, 1528.88);
  assert.equal(full.unpaidDeduction, 0);
  const missing = fullMonthRegister(2026, 12, 31);
  missing.days.pop();
  assert.equal(calculateHv17MonthlyFixedEntitlement({
    monthlyFixedCents: 152888, competenceDate: "2026-12-01", attendance: missing, archivedRule: archivedMonthlyFixedRule
  }).status, "incomplete");
});

test("HV17 art. 113 deducts only explicit unpaid quantities and does not deduct paid leave", () => {
  const attendance = fullMonthRegister(2026, 12, 31, {
    "2026-12-03": { unpaidDays: 1 },
    "2026-12-04": { unpaidHours: 2 },
    "2026-12-05": { causale: "Ferie", ferie_hours: 8 }
  });
  const result = calculateHv17MonthlyFixedEntitlement({
    monthlyFixedCents: 152888, competenceDate: "2026-12-01", attendance, archivedRule: archivedMonthlyFixedRule
  });
  const expected = Math.round(152888 / 26) + Math.round(152888 / 173 * 2);
  assert.equal(result.status, "calculated");
  assert.equal(result.unpaidDeduction, Number((expected / 100).toFixed(2)));
  assert.equal(result.fixedEntitlement, Number(((152888 - expected) / 100).toFixed(2)));
  assert.equal(result.unpaidDayUnits, 1);
  assert.equal(result.unpaidHours, 2);
});

test("HV17 art. 113 rejects duplicate dates and overlapping unpaid day/hour evidence", () => {
  const duplicate = fullMonthRegister(2026, 12, 31);
  duplicate.days[1].date = duplicate.days[0].date;
  assert.equal(calculateHv17MonthlyFixedEntitlement({
    monthlyFixedCents: 152888, competenceDate: "2026-12-01", attendance: duplicate
  }).status, "incomplete");
  const overlap = fullMonthRegister(2026, 12, 31, {
    "2026-12-03": { unpaidDays: 1, unpaidHours: 2 }
  });
  assert.equal(calculateHv17MonthlyFixedEntitlement({
    monthlyFixedCents: 152888, competenceDate: "2026-12-01", attendance: overlap
  }).status, "incomplete");
});

test("HV17 art. 113 uses the imported attendance register and refuses blank or incomplete dates", () => {
  const days = Array.from({ length: 30 }, (_, index) => ({
    date: "2026-09-" + String(index + 1).padStart(2, "0"),
    ordinary_hours: 6, overtime_hours: 0, ferie_hours: null, paid_leave_hours: null,
    unpaidDays: null, unpaidHours: null, codes: [], status: "presenza o causale registrata"
  }));
  const parsedPayroll = {
    attendance: { period: "SETTEMBRE 2026", contractedMonthlyHours: 180, totals: { ordinary: 180, ferie: 0 }, days },
    payroll_items: []
  };
  const full = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-01", parsedPayroll
  });
  assert.equal(full.provisional.fixedEntitlement.status, "calculated");
  assert.equal(full.provisional.fixedEntitlement.fixedEntitlement, 1468.88);
  const incompleteDays = days.map(day => ({ ...day }));
  incompleteDays[5] = { ...incompleteDays[5], ordinary_hours: null, status: "nessuna presenza o causale indicata" };
  const incomplete = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-01",
    parsedPayroll: { ...parsedPayroll, attendance: { ...parsedPayroll.attendance, days: incompleteDays } }
  });
  assert.equal(incomplete.provisional.fixedEntitlement.status, "incomplete");
  assert.match(incomplete.provisional.fixedEntitlement.note, /giornate senza ore né causale/);
});

test("HV17 art. 113 accepts monthly hours only from an explicitly labelled ORE CCNL payslip field", () => {
  const days = Array.from({ length: 30 }, (_, index) => ({
    date: "2026-09-" + String(index + 1).padStart(2, "0"),
    ordinary_hours: 6, overtime_hours: 0, ferie_hours: null, paid_leave_hours: null,
    unpaidDays: 0, unpaidHours: 0, codes: [], status: "presenza o causale registrata"
  }));
  const base = {
    section: "gpg", level: "4", competenceDate: "2026-09-01",
    parsedPayroll: {
      attendance: { period: "SETTEMBRE 2026", totals: { ordinary: 180 }, days },
      values: { ore_mensili: 180 },
      evidence: { ore_mensili: "ORE CCNL 180,00" },
      payroll_items: []
    }
  };
  const verified = buildLabourConsultantReport(base);
  assert.equal(verified.provisional.fixedEntitlement.status, "calculated");
  assert.equal(verified.provisional.fixedEntitlement.requiredHours, 180);
  assert.equal(verified.provisional.fixedEntitlement.requiredHoursSource, "voce ORE CCNL stampata nel cedolino");

  const unlabelled = buildLabourConsultantReport({
    ...base,
    parsedPayroll: { ...base.parsedPayroll, evidence: { ore_mensili: "ORE MENSILI 180,00" } }
  });
  assert.equal(unlabelled.provisional.fixedEntitlement.status, "incomplete");
  assert.match(unlabelled.provisional.fixedEntitlement.note, /voce ORE CCNL.*programmazione mensile completa.*divisore 173 non dimostra/);
});

test("HV17 art. 113: ORE CCNL G4 without the daily attendance register does not prove full-month coverage", () => {
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-01",
    parsedPayroll: {
      attendance: null,
      values: { ore_mensili: 173 },
      evidence: { ore_mensili: "ORE CCNL · 173,00" },
      payroll_items: []
    }
  });
  assert.equal(report.provisional.fixedEntitlement.status, "incomplete");
  assert.match(report.provisional.fixedEntitlement.note, /statino non identifica e copre tutte le giornate/);
});

test("Securpol: ricostruisce il monte ore da un mese completo e ore ferie verificate", () => {
  const workDays=["03","04","07","08","11","12","15","16","19","20","23","24","27"];
  const ferieDays=["01","05","06","09","10","13","14","17","18","21","22"];
  const restDays=new Map([["02","riposo"],["25","riposo_compensativo"],["26","riposo"],["28","riposo_compensativo"],["29","riposo"],["30","riposo_compensativo"]]);
  const workSet=new Set(workDays), ferieSet=new Set(ferieDays);
  const days=Array.from({length:30},(_,index)=>{
    const day=String(index+1).padStart(2,"0"),date="2026-09-"+day;
    if(ferieSet.has(day)) return {date,ordinary_hours:null,overtime_hours:null,ferie_hours:7.25,paid_leave_hours:null,unpaidDays:0,unpaidHours:0,codes:["FE"],status:"presenza o causale registrata"};
    if(workSet.has(day)) return {date,ordinary_hours:7.25,overtime_hours:0.5,ferie_hours:null,paid_leave_hours:null,unpaidDays:0,unpaidHours:0,codes:[],status:"presenza o causale registrata"};
    return {date,ordinary_hours:null,overtime_hours:null,ferie_hours:null,paid_leave_hours:null,unpaidDays:0,unpaidHours:0,codes:[],status:"presenza o causale registrata"};
  });
  const shifts=[
    ...workDays.map(day=>({date:"2026-09-"+day,type:"turno",start_time:"06:00",end_time:"14:00",post:"POSTAZIONE TEST"})),
    ...ferieDays.map(day=>({date:"2026-09-"+day,type:"ferie",post:""})),
    ...[...restDays].map(([day,type])=>({date:"2026-09-"+day,type,post:""}))
  ];
  const parsedPayroll={
    attendance:{period:"SETTEMBRE 2026",totals:{ordinary:94.25,ferie:79.75,straordinario:6.5},days},
    payroll_items:[]
  };
  const report=buildLabourConsultantReport({section:"gpg",level:"4",competenceDate:"2026-09-01",shifts,parsedPayroll,scheduleSystem:"6+1+1"});
  assert.equal(report.provisional.fixedEntitlement.status,"calculated");
  assert.equal(report.provisional.fixedEntitlement.requiredHours,174);
  assert.match(report.provisional.fixedEntitlement.requiredHoursSource,/programmazione completa 6\+1\+1/);
  assert.equal(report.provisional.fixedEntitlement.unpaidDeduction,0);
});

test("HV17 roster reconstruction rejects a date classified as both rest and paid leave", () => {
  const days = Array.from({ length: 30 }, (_, index) => {
    const date = "2026-09-" + String(index + 1).padStart(2, "0");
    return index === 0
      ? { date, ordinary_hours: 0, ferie_hours: null, paid_leave_hours: null, codes: [], status: "nessuna presenza o causale indicata" }
      : { date, ordinary_hours: 0, ferie_hours: 7.25, codes: ["FE"], status: "ferie" };
  });
  const shifts = [
    { date: "2026-09-01", type: "riposo" },
    { date: "2026-09-01", type: "ferie" },
    ...Array.from({ length: 29 }, (_, index) => ({
      date: "2026-09-" + String(index + 2).padStart(2, "0"),
      type: "ferie"
    }))
  ];
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-01",
    shifts, scheduleSystem: "6+1+1",
    parsedPayroll: { attendance: { period: "SETTEMBRE 2026", days }, payroll_items: [] }
  });
  assert.notEqual(report.provisional.fixedEntitlement.requiredHours, 217.5);
  assert.doesNotMatch(report.provisional.fixedEntitlement.requiredHoursSource || "", /programmazione completa 6\+1\+1/);
});

test("Securpol settembre: una programmazione incompleta non produce un monte ore mensile stimato", () => {
  const days=Array.from({length:30},(_,index)=>({
    date:"2026-09-"+String(index+1).padStart(2,"0"),
    ordinary_hours:0,overtime_hours:0,ferie_hours:null,paid_leave_hours:null,
    unpaidDays:0,unpaidHours:0,codes:[],status:"nessuna presenza o causale indicata"
  }));
  const shifts=Array.from({length:29},(_,index)=>({
    date:"2026-09-"+String(index+1).padStart(2,"0"),
    type:index%3===0?"riposo": "turno",start_time:index%3===0?"":"06:00",end_time:index%3===0?"":"14:00"
  }));
  const report=buildLabourConsultantReport({
    section:"gpg",level:"4",competenceDate:"2026-09-01",shifts,scheduleSystem:"6+1+1",
    parsedPayroll:{attendance:{period:"SETTEMBRE 2026",days},values:{},evidence:{},payroll_items:[]}
  });
  assert.equal(report.provisional.fixedEntitlement.status,"incomplete");
  assert.equal(report.provisional.fixedEntitlement.requiredHours ?? null,null);
});

test("HV17 art. 113 never uses the 173 hourly divisor as proof of the monthly schedule", () => {
  const days = Array.from({ length: 30 }, (_, index) => ({
    date: "2026-09-" + String(index + 1).padStart(2, "0"),
    ordinary_hours: 8, overtime_hours: 0, ferie_hours: null, paid_leave_hours: null,
    unpaidDays: 0, unpaidHours: 0, codes: [], status: "presenza o causale registrata"
  }));
  const report = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-09-01",
    parsedPayroll: { attendance: { period: "SETTEMBRE 2026", totals: { ordinary: 240 }, days }, payroll_items: [] }
  });
  assert.equal(report.provisional.fixedEntitlement.status, "incomplete");
  assert.match(report.provisional.fixedEntitlement.note, /divisore 173 non dimostra da solo/);
});


test("Securpol settembre: le sei giornate vuote dello statino non vengono trasformate automaticamente in riposi", () => {
  const ferie = new Set(["01","04","05","06","07","08","09","12","13","14","15"]);
  const lavorate = new Set(["16","17","18","20","21","22","23","24","25","26","28","29","30"]);
  const straordinario = new Map([
    ["16",0.75],["17",4.75],["18",1.5],["20",0.75],["21",4.75],["22",0.75],
    ["23",0.75],["24",4.75],["25",4.75],["26",2.75],["28",4.75],["29",4.75],["30",4.75]
  ]);
  const days = Array.from({length:30},(_,index)=>{
    const day=String(index+1).padStart(2,"0");
    const date="2026-09-"+day;
    if(ferie.has(day)) return {date,ordinary_hours:null,overtime_hours:null,ferie_hours:7.25,codes:["FE"],status:"presenza o causale registrata"};
    if(lavorate.has(day)) return {date,ordinary_hours:7.25,overtime_hours:straordinario.get(day),ferie_hours:null,codes:[],status:"presenza o causale registrata"};
    return {date,ordinary_hours:null,overtime_hours:null,ferie_hours:null,codes:[],status:"nessuna presenza o causale indicata"};
  });
  const report=buildLabourConsultantReport({
    section:"gpg",level:"4",competenceDate:"2026-09-01",
    parsedPayroll:{attendance:{period:"SETTEMBRE 2026",totals:{ordinary:94.25,ferie:79.75,straordinario:40.5},days},payroll_items:[]}
  });
  assert.equal(report.provisional.fixedEntitlement.status,"incomplete");
  assert.match(report.provisional.fixedEntitlement.note,/giornate senza ore né causale/);
});


test("compares official gross, deductions and net with the archived previous payslip", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-10-01",
    parsedPayroll: {
      payroll_items: [
        { label: "TOTALE COMPETENZE", competence: "1.600,00" },
        { label: "TOTALE TRATTENUTE", withholding: "300,00" },
        { label: "NETTO DEL MESE", competence: "1.300,00" }
      ]
    },
    previousReport: {
      competenceDate: "2026-09-01",
      payroll: {
        summary: {
          grossCompetence: "1.500,00",
          totalWithholding: "280,00",
          netPay: "1.220,00"
        }
      }
    }
  });
  assert.equal(report.monthComparison.status, "compared");
  assert.deepEqual(report.monthComparison.items.map(item => item.difference), [100, 20, 80]);
  assert.deepEqual(report.monthComparison.items.map(item => item.previous), [1500, 280, 1220]);
  assert.equal(report.monthComparison.previousCompetence, "2026-09-01");
});

test("does not turn missing previous-month payroll totals into zero in the comparison", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-10-01",
    parsedPayroll: {
      payroll_items: [
        { label: "TOTALE COMPETENZE", competence: "1.600,00" },
        { label: "TOTALE TRATTENUTE", withholding: "300,00" },
        { label: "NETTO DEL MESE", competence: "1.300,00" }
      ]
    },
    previousReport: {
      competenceDate: "2026-09-01",
      payroll: { summary: { grossCompetence: null, totalWithholding: null, netPay: null } }
    }
  });
  assert.equal(report.monthComparison.status, "incomplete");
  assert.deepEqual(report.monthComparison.items.map(item => item.difference), [null, null, null]);
});

test("recognizes explicit vigilanza fissa wording from imported shift description and calculates fixed night allowance", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-01",
    shifts: [{
      date: "2026-09-18",
      type: "turno",
      start_time: "22:00",
      end_time: "06:00",
      description: "VIGILANZA FISSA NOTTURNA",
      post: "Ingresso principale"
    }]
  });
  const allowance = report.fixedAllowances.items.find(item => item.code === "night_allowance_fixed");
  assert.ok(allowance);
  assert.equal(allowance.amountCents, 418);
  assert.equal(report.fixedAllowances.pending.some(item => item.status === "post_type_not_confirmed"), false);
});

test("recognizes vigilanza fissa notturna when the imported PDF stores the wording in postazione", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-09-01",
    shifts: [{
      date: "2026-09-19",
      type: "turno",
      start_time: "22:00",
      end_time: "06:00",
      postazione: "VIGILANZA FISSA NOTTURNA"
    }]
  });
  const allowance = report.fixedAllowances.items.find(item => item.code === "night_allowance_fixed");
  assert.ok(allowance, "la dicitura presente in postazione deve attivare il riconoscimento del servizio fisso");
  assert.equal(allowance.amountCents, 418);
});

test("explains that registered shifts exist when the attendance register is missing", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-12-01",
    shifts: [
      { date: "2026-12-02", type: "turno", start_time: "06:00", end_time: "14:00", hours: 8, post: "Postazione A" },
      { date: "2026-12-03", type: "turno", start_time: "14:00", end_time: "22:00", hours: 8, post: "Postazione B" }
    ]
  });
  assert.equal(report.time.totals.workedMinutes, 960);
  assert.match(report.provisional.fixedAccrualToDate.note, /2 giornate.*16 ore/);
  assert.match(report.provisional.fixedAccrualToDate.note, /statino/);
});


test("uses a user-confirmed payslip observation as a reference when no published section table exists", () => {
  const observed = makeSalaryComponent({
    id: "payslip-portierato-level-4-history",
    ccnl: "HV17",
    section: "portierato",
    level: "4",
    code: "base_pay",
    amount: "1296,43",
    status: "user_confirmed",
    sourceType: "payslip_observation",
    effectiveFrom: "2026-09-01",
    evidence: "Valore osservato nel cedolino storico archiviato"
  }).component;
  const report = buildLabourConsultantReport({
    section: "portierato",
    level: "4",
    competenceDate: "2026-12-01",
    salaryComponents: [observed]
  });
  assert.equal(report.salary.basePay, 1296.43);
  assert.equal(report.salary.canClaimContractualMinimum, false);
});


test("calculates fixed accrual from a contiguous partial attendance register without inventing missing dates", () => {
  const days = Array.from({ length: 7 }, (_, index) => ({
    date: `2026-12-${String(index + 1).padStart(2, "0")}`,
    ordinary_hours: 8
  }));
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-12-18",
    parsedPayroll: { attendance: { period: "dicembre 2026", days } }
  });
  assert.equal(report.provisional.fixedAccrualToDate.status, "calculated");
  assert.equal(report.provisional.fixedAccrualToDate.asOfDate, "2026-12-07");
  assert.equal(report.provisional.fixedAccrualToDate.payableDayUnits, 7);
  assert.equal(report.provisional.fixedEntitlement.status, "incomplete");
});

test("stops fixed accrual before the first missing attendance date", () => {
  const days = [1, 2, 3, 5, 6, 7].map(day => ({
    date: `2026-12-${String(day).padStart(2, "0")}`,
    ordinary_hours: 8
  }));
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-12-18",
    parsedPayroll: { attendance: { period: "dicembre 2026", days } }
  });
  assert.equal(report.provisional.fixedAccrualToDate.status, "calculated");
  assert.equal(report.provisional.fixedAccrualToDate.asOfDate, "2026-12-03");
  assert.equal(report.provisional.fixedAccrualToDate.payableDayUnits, 3);
});


test("does not accrue shifts or premiums for a future competence month", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2027-01-01",
    analysisAsOfDate: "2026-12-30",
    analysisAsOfTime: "2026-12-30T12:00:00",
    shifts: [
      {
        date: "2027-01-03",
        type: "riposo_lavorato",
        start_time: "18:00",
        end_time: "06:00",
        rest_worked: true,
        rest_role: "weekly_rest",
        post: "Postazione"
      }
    ]
  });

  assert.equal(report.time.totals.workedMinutes, 0);
  assert.equal(report.time.totals.nightMinutes, 0);
  assert.equal(report.time.totals.sundayMinutes, 0);
  assert.equal(report.premiumAllocation.sunday.minutes, 0);
  assert.equal(report.overtime.totalCandidateMinutes, 0);
  assert.equal(report.restCycle.totals.workedRestDays, 0);
  assert.deepEqual(report.restCycle.totals.workedRestDates, []);
  assert.equal(report.paidPauses.requiredDays, 0);
  assert.equal(report.monthlySupplements.asOfDate, "2026-12-30");
});

test("excludes future scheduled Sundays from hours and premiums already accrued", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-12-01",
    analysisAsOfDate: "2026-12-18",
    shifts: [
      { date: "2026-12-13", type: "turno", start_time: "06:00", end_time: "14:00", post: "Postazione" },
      { date: "2026-12-20", type: "turno", start_time: "06:00", end_time: "22:00", post: "Postazione" }
    ]
  });
  assert.equal(report.time.totals.sundayMinutes, 480);
  assert.equal(report.premiumAllocation.sunday.minutes, 480);
  assert.equal(report.time.days.some(day => day.date === "2026-12-20"), false);
});


test("uses an explicit local as-of time and excludes a future worked-rest shift from payroll evidence", () => {
  const shift = {
    date: "2026-12-23", type: "riposo_lavorato",
    start_time: "18:00", end_time: "06:00",
    rest_worked: true, rest_role: "weekly_rest", post: "Postazione"
  };
  const before = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-12-01",
    analysisAsOfDate: "2026-12-23", analysisAsOfTime: "2026-12-23T13:41:00",
    shifts: [shift]
  });
  assert.equal(before.time.totals.workedMinutes, 0);
  assert.equal(before.restCycle.totals.workedRestDays, 0);
  assert.equal(before.payrollRestQuantityEvidence.explicitWorkedRestDays, 0);

  const during = buildLabourConsultantReport({
    section: "gpg", level: "4", competenceDate: "2026-12-01",
    analysisAsOfDate: "2026-12-23", analysisAsOfTime: "2026-12-23T19:00:00",
    shifts: [shift]
  });
  assert.equal(during.time.totals.workedMinutes, 60);
  assert.equal(during.restCycle.totals.workedRestDays, 1);
  assert.equal(during.payrollRestQuantityEvidence.explicitWorkedRestDays, 1);
});

test("selects archived HV17 rules by section and uses archived art. 115 divisors", () => {
  const gpg = buildLabourConsultantReport({ section: "gpg", level: "4", competenceDate: "2026-12-01" });
  const gpgIds = gpg.referenceLibrary.applicableRules.map(rule => rule.id);
  assert.ok(gpgIds.includes("HV17-ART74-PAUSA"));
  assert.ok(gpgIds.includes("HV17-MINIMI-GPG-2026-12"));
  assert.ok(!gpgIds.includes("HV17-MINIMI-FIDUCIARI-2026-12"));
  assert.equal(gpg.salary.dailyDivisor, 26);
  assert.equal(gpg.salary.hourlyDivisor, 173);
  const fiduciary = buildLabourConsultantReport({ section: "security", level: "D", competenceDate: "2026-12-01" });
  const fiduciaryIds = fiduciary.referenceLibrary.applicableRules.map(rule => rule.id);
  assert.ok(fiduciaryIds.includes("HV17-MINIMI-FIDUCIARI-2026-12"));
  assert.ok(!fiduciaryIds.includes("HV17-MINIMI-GPG-2026-12"));
});


test("includes archived art. 73 and art. 75 rules only in the GPG knowledge context", () => {
  const gpg = buildLabourConsultantReport({ section: "gpg", level: "4", competenceDate: "2026-12-01" });
  const ids = gpg.referenceLibrary.applicableRules.map(rule => rule.id);
  assert.ok(ids.includes("HV17-ART73-RIPOSO-SETTIMANALE"));
  assert.ok(ids.includes("HV17-ART75-CICLO-CONTINUO"));
  const security = buildLabourConsultantReport({ section: "security", level: "D", competenceDate: "2026-12-01" });
  const securityIds = security.referenceLibrary.applicableRules.map(rule => rule.id);
  assert.ok(!securityIds.includes("HV17-ART73-RIPOSO-SETTIMANALE"));
  assert.ok(!securityIds.includes("HV17-ART75-CICLO-CONTINUO"));
});


test("compares official gross, withholding and net totals with the previous archived payslip", () => {
  const report = buildLabourConsultantReport({
    section: "gpg",
    level: "4",
    competenceDate: "2026-11-01",
    parsedPayroll: {
      summary: { grossCompetence: 3042.21, totalWithholding: 905.66, netPay: 2137.00 }
    },
    previousReport: {
      competenceDate: "2026-10-01",
      payroll: {
        summary: { grossCompetence: 2800.00, totalWithholding: 820.00, netPay: 1980.00 }
      }
    }
  });
  assert.equal(report.monthComparison.status, "compared");
  assert.equal(report.monthComparison.previousCompetence, "2026-10-01");
  assert.deepEqual(report.monthComparison.items.map(item => item.difference), [242.21, 85.66, 157.00]);
});

test("includes explicitly marked not-enjoyed weekly or compensatory rest in worked time",()=>{const report=buildLabourConsultantReport({section:"gpg",level:"4",competenceDate:"2026-12-01",shifts:[{date:"2026-12-05",type:"riposo",rest_role:"weekly_rest",is_rest_not_enjoyed:true,start_time:"06:00",end_time:"18:00",hours:12},{date:"2026-12-13",type:"riposo_compensativo",rest_role:"compensatory_rest",is_rest_not_enjoyed:true,start_time:"06:00",end_time:"14:00",hours:8}]});assert.equal(report.time.totals.workedMinutes,1200);assert.equal(report.restCycle.totals.weeklyRestWorkedDays,1);assert.equal(report.restCycle.totals.compensatoryRestWorkedDays,1);});


test("does not invent worked weekly rests from dates or a generic roster", () => {
  const report=buildLabourConsultantReport({section:"gpg",level:"4",competenceDate:"2026-12-22",scheduleSystem:"6+1+1",shifts:[
    {date:"2026-12-07",type:"turno",start_time:"18:00",end_time:"06:00",hours:12},
    {date:"2026-12-08",type:"turno"},
    {date:"2026-12-15",type:"turno",start_time:"06:00",end_time:"14:00",hours:8},
    {date:"2026-12-16",type:"turno"},
    {date:"2026-12-23",type:"turno",start_time:"18:00",end_time:"06:00",hours:12}
  ]});
  assert.equal(report.restCycle.totals.weeklyRestWorkedDays,0);
  assert.equal(report.restCycle.totals.compensatoryRestDays,0);
  assert.equal(report.payrollRestQuantityEvidence.explicitWorkedRestDays,0);
  assert.equal(report.referenceLibrary.internetResearch.noAiAgent,true);
  assert.ok(report.referenceLibrary.internetResearch.links.some(link=>link.id==="cnel"));
});
