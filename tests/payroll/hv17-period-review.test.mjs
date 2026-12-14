import test from "node:test";
import assert from "node:assert/strict";
import { reviewHv17PayrollPeriod } from "../../src/payroll/hv17-period-review.js";

function fixture() {
  return {
    shiftResult: {
      shifts: [
        { date: "2026-12-01", type: "turno", post: "RONDA", start_time: "06:00", end_time: "14:00" },
        { date: "2026-12-01", type: "turno", post: "ENNIO", start_time: "14:00", end_time: "18:00" },
        { date: "2026-12-02", type: "ferie", post: "" }
      ]
    },
    payrollResult: {
      profile: { company: "SECURPOL SPA" },
      payroll_items: [
        { code: "Z40030", label: "Straordinario 30%", competence: "50,00",
          evidence: "Z40030 Straordinario 30% 11,67295 4,00000 ORE 50,00" },
        { code: "X99", label: "Voce non classificata", competence: "12,00", evidence: "X99 Voce non classificata 12,00" }
      ],
      attendance: { days: [{ date: "2026-12-02", codes: ["FE"], ferie_hours: 8 }] }
    }
  };
}

test("creates one period review without mutating reader payloads", () => {
  const input = fixture();
  const original = structuredClone(input);
  const result = reviewHv17PayrollPeriod(input);

  assert.equal(result.shifts.length, 2);
  assert.deepEqual(result.shifts.map(row => row.post), ["RONDA", "ENNIO"]);
  assert.equal(result.payrollLines.length, 2);
  assert.equal(result.payrollLedger.rows.length, 2);
  assert.equal(result.monetaryReview.readableCompetenceSubtotal, 50);
  assert.equal(result.monetaryReview.grossPay, null);
  assert.equal(result.monetaryReview.netPay, null);
  assert.equal(result.readiness.monetaryRowsReviewed, true);
  assert.equal(result.hoursComparison.shiftsAnalyzed, 2);
  assert.equal(result.absences.discrepancies.length, 0);
  assert.equal(result.readiness.readersMutated, false);
  assert.equal(result.readiness.persistentDataWritten, false);
  assert.equal(result.readiness.monetaryComparisonPerformed, false);
  assert.deepEqual(input, original);
  assert.equal(result.status, "review-requires-manual-review");
});

test("keeps overlapping night and Sunday hours non-additive in the consolidated result", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [
      { date: "2026-12-12", type: "turno", post: "RONDA", start_time: "22:00", end_time: "06:00" }
    ] },
    payrollResult: { payroll_items: [
      { code: "N1", label: "Ore ordinarie", quantity: 8, unit: "ORE", competence: 100 },
      { code: "N2", label: "Lavoro notturno", quantity: 8, unit: "ORE", competence: 20 }
    ] }
  });
  assert.equal(result.hoursComparison.totalsAreNonAdditive, true);
  assert.equal(result.readiness.monetaryComparisonPerformed, false);
  assert.equal(result.shifts[0].durationMinutes, 480);
});

test("reports invalid comparison input as a review blocker instead of hiding the error", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [
      { date: "2026-02-30", type: "turno", post: "POSTO", start_time: "06:00", end_time: "14:00" }
    ] },
    payrollResult: { payroll_items: [] }
  });
  assert.equal(result.status, "review-blocked-invalid-reader-data");
  assert.equal(result.hoursComparison, null);
  assert.ok(result.warnings.some(item => item.source === "dati lettori"));
});


test("compares fixed monthly pay only with an explicit period end and reader values", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: { payroll_items: [] },
    payrollPeriodEndDate: "2026-12-13",
    contractProfile: {
      section: "private-security",
      level: "4",
      role: "Guardia particolare giurata",
      employmentType: "full-time",
      scheduleType: "6+1+1",
      weeklyContractMinutes: 2400,
      effectiveDate: "2026-12-01",
      seniorityStartDate: "2017-05-10",
      edrStatus: "unknown",
      readerValues: { paga_base: 1528.88, scatti: 63.39 }
    }
  });
  assert.equal(result.fixedPayReview.monthlyMinimum, 1528.88);
  assert.equal(result.fixedPayReview.seniorityTotal, 63.39);
  assert.equal(result.fixedPayReview.comparisons.pagaBase.status, "match");
  assert.equal(result.fixedPayReview.comparisons.scatti.status, "match");
  assert.equal(result.readiness.fixedMonthlyPayReviewed, true);
});

test("does not run fixed-pay comparison without an explicit payroll period end", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: { payroll_items: [] },
    contractProfile: {
      section: "private-security",
      level: "4",
      role: "Guardia particolare giurata",
      employmentType: "full-time",
      scheduleType: "6+1+1",
      weeklyContractMinutes: 2400,
      effectiveDate: "2026-12-01",
      seniorityStartDate: "2017-05-10",
      edrStatus: "unknown"
    }
  });
  assert.equal(result.fixedPayReview, null);
  assert.equal(result.readiness.fixedMonthlyPayReviewed, false);
});


test("uses the Securpol Zucchetti page header as the fixed-pay source when supplied", () => {
  const pageText = `
    Paga base           Scatti
    RETRIBUZIONE
    I I                         1.468,88000                 84,52000
    PROSSIMO SCATTO                                      TOTALE
    7-2027                                              1.553,40000
    VOCI VARIABILI DEL MESE
  `;
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: { profile: { company: "SECURPOL SPA" }, payroll_items: [] },
    payrollPageTexts: [{ pageNumber: 2, text: pageText }],
    payrollPeriodEndDate: "2026-12-13",
    contractProfile: {
      section: "private-security",
      level: "4",
      role: "Guardia particolare giurata",
      employmentType: "full-time",
      scheduleType: "6+1+1",
      weeklyContractMinutes: 2400,
      effectiveDate: "2026-12-01",
      seniorityStartDate: "2017-05-10",
      edrStatus: "unknown"
    }
  });
  assert.equal(result.fixedPayExtraction.status, "extracted");
  assert.equal(result.fixedPayExtraction.pageNumber, 2);
  assert.equal(result.fixedPayReview.comparisons.pagaBase.actual, 1468.88);
  assert.equal(result.fixedPayReview.comparisons.scatti.actual, 84.52);
  assert.equal(result.fixedPayReview.comparisons.pagaBase.status, "difference-review");
});


test("ignores absent page text safely for non-Securpol or missing page input", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: { profile: { company: "G4 VIGILANZA" }, payroll_items: [] },
    payrollPageTexts: null
  });
  assert.equal(result.fixedPayExtraction, null);
  assert.equal(result.fixedPayReview, null);
});


test("exposes G4 printed fixed-pay header separately without treating P.B.T.C. as a verified minimum", () => {
  const pageText = `
    RETRIBUZIONE DI FATTO          1.296,43
    QUAL. QUALIFICA PORTIERE PRIVATO
    P.B.T.C.                       1.281,43
    SCATTI ANZ                     15,00
  `;
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: { profile: { company: "G4 VIGILANZA" }, payroll_items: [] },
    payrollPageTexts: [{ pageNumber: 1, text: pageText }]
  });
  assert.equal(result.g4FixedPayExtraction.status, "extracted");
  assert.deepEqual(result.g4FixedPayExtraction.printedValues, {
    retribuzioneDiFatto: 1296.43,
    pbtc: 1281.43,
    scattiAnzianita: 15
  });
  assert.equal(result.fixedPayReview, null);
});


test("period review flags arithmetic differences only for explicitly supplied formula rows", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: { payroll_items: [
      {
        code: "M1", label: "Maggiorazione campione", competence: "65,00",
        calculation: { mode: "premium-only", quantityUnit: "hours", base: 50, quantity: 4, ratePercent: 30 }
      },
      {
        code: "M2", label: "Voce non verificabile", competence: "20,00"
      }
    ] }
  });
  assert.equal(result.lineArithmeticReview.reviewed.length, 1);
  assert.equal(result.lineArithmeticReview.reviewed[0].expectedAmount, 60);
  assert.equal(result.lineArithmeticReview.discrepancies.length, 1);
  assert.equal(result.lineArithmeticReview.notComparable.length, 1);
  assert.equal(result.readiness.payrollLineArithmeticReviewed, true);
  assert.equal(result.readiness.monetaryComparisonPerformed, false);
});


test("integrates G4 printed unit-rate arithmetic with Sunday and night shift quantities", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [
      { date: "2026-12-13", type: "turno", post: "POSTO FISSO", start_time: "22:00", end_time: "06:00" }
    ] },
    payrollResult: {
      profile: { company: "G4 VIGILANZA" },
      payroll_items: [
        { code: "8002", label: "LAVORO ORDINARIO (giorni)", competence: "1.296,43", evidence: "8002 LAVORO ORDINARIO (giorni) 22,00 58,92864 1.296,43" },
        { code: "8034", label: "LAV.DOMEN. solo magg. 15%", competence: "2,25", evidence: "8034 LAV.DOMEN. solo magg. 15% 2,00 1,12407 2,25" },
        { code: "8019", label: "LAV. STRAORD. NOTT.35%", competence: "80,93", evidence: "8019 LAV. STRAORD. NOTT.35% 8,00 10,11665 80,93" }
      ]
    }
  });
  assert.equal(result.lineArithmeticReview.reviewed.length, 3);
  assert.equal(result.lineArithmeticReview.discrepancies.length, 0);
  assert.equal(result.hoursComparison.comparisons.find(row => row.category === "ordinary").status, "not-separately-reported");
  assert.equal(result.hoursComparison.comparisons.find(row => row.category === "sunday").expectedHours, 2);
  assert.equal(result.hoursComparison.comparisons.find(row => row.category === "sunday").payrollHours, 2);
  assert.equal(result.hoursComparison.comparisons.find(row => row.category === "night").expectedHours, 8);
  assert.equal(result.hoursComparison.comparisons.find(row => row.category === "night").payrollHours, 8);
  assert.equal(result.readiness.monetaryComparisonPerformed, false);
});


test("period review validates Securpol printed unit-rate arithmetic for all sampled variable rows", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: {
      profile: { company: "SECURPOL SPA" },
      payroll_items: [
        { code: "Z00001", label: "Retribuzione", competence: "896,19", evidence: "Z00001 Retribuzione 59,74615 15,00000 GG 896,19" },
        { code: "Z00250", label: "Ferie godute", competence: "657,21", evidence: "Z00250 Ferie godute 59,74615 11,00000 GG 657,21" },
        { code: "Z40030", label: "Straordinario 30%", competence: "472,75", evidence: "Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75" },
        { code: "000293", label: "IND.LAV.DOMENICA", competence: "11,36", evidence: "000293 IND.LAV.DOMENICA 0,71000 16,00000 ORE 11,36" },
        { code: "001226", label: "Buoni pasto CIT BARI BAT", benefit: "68,77", evidence: "001226 Buoni pasto CIT BARI BAT 5,29000 13,00000 GG (68,77)" },
        { code: "001367", label: "RIPOSI NON GODUTI 40%", competence: "167,29", evidence: "001367 RIPOSI NON GODUTI 40% 83,64462 2,00000 GG 167,29" },
        { code: "004095", label: "PIANT.FISSO DIURNO", competence: "4,55", evidence: "004095 PIANT.FISSO DIURNO 0,65000 7,00000 GG 4,55" },
        { code: "004096", label: "IND.LAV.NOTT. (SNPF)", competence: "25,08", evidence: "004096 IND.LAV.NOTT. (SNPF) 4,18000 6,00000 GG 25,08" }
      ]
    }
  });
  assert.equal(result.lineArithmeticReview.reviewed.length, 8);
  assert.equal(result.lineArithmeticReview.discrepancies.length, 0);
  assert.equal(result.lineArithmeticReview.notComparable.length, 0);
  assert.equal(result.readiness.payrollLineArithmeticReviewed, true);
  assert.equal(result.readiness.monetaryComparisonPerformed, false);
});


test("period review reconciles Securpol first-page overtime summary with the payroll line", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: {
      profile: { company: "SECURPOL SPA" },
      payroll_items: [{
        code: "Z40030", label: "Straordinario 30%", competence: "472,75",
        evidence: "Z40030 Straordinario 30% 11,67295 40,50000 ORE 472,75"
      }]
    },
    payrollPageTexts: [{
      pageNumber: 1,
      text: "Ore ordinarie 94,15hm FE FERIE 79,45hm ST STRAORDINARIO 40,30hm"
    }]
  });
  assert.equal(result.securpolAttendanceSummary.status, "extracted");
  assert.equal(result.securpolAttendanceSummary.values.overtimeHours, 40.5);
  assert.equal(result.securpolAttendanceOvertimeReview.status, "match");
  assert.equal(result.securpolAttendanceOvertimeReview.differenceHours, 0);
  assert.equal(result.readiness.attendanceOvertimeCompared, true);
});


test("extracts G4 leave balances from Cedolino TS and feeds the absence review", () => {
  const header = "                                                                                                FERIE A.P.            FERIE MAT.      FERIE GOD.            FERIE RES.         PERMESSI A.P.       PERMESSI MAT.     PERMESSI GOD.     PERMESSI RES.      ROL A.P.            ROL MAT.             ROL. GOD.           ROL. RES.";
  const values = "                                                                                                                          16,51                8,56                7,95                              36,00                                 36,00";
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: { profile: { company: "G4 VIGILANZA" }, payroll_items: [] },
    payrollPageTexts: [{ pageNumber: 2, text: "G4 page 1\n" + header + "\n\n" + values }]
  });
  assert.equal(result.g4LeaveBalanceExtraction.status, "extracted");
  assert.equal(result.g4LeaveBalanceExtraction.pageNumber, 2);
  assert.equal(result.absences.leaveBalances.ferie.accrued, 16.51);
  assert.equal(result.absences.leaveBalances.ferie.used, 8.56);
  assert.equal(result.absences.leaveBalances.ferie.residual, 7.95);
  assert.equal(result.absences.leaveBalances.permessi.accrued, 36);
  assert.equal(result.absences.leaveBalances.permessi.residual, 36);
  assert.equal(result.absences.leaveBalances.rol.accrued, null);
  assert.equal(result.readiness.leaveBalancesRead, true);
  assert.equal(result.absences.hoursConversionPerformed, false);
});

test("explicit reader leave balances take precedence over G4 page extraction", () => {
  const header = "                                                                                                FERIE A.P.            FERIE MAT.      FERIE GOD.            FERIE RES.         PERMESSI A.P.       PERMESSI MAT.     PERMESSI GOD.     PERMESSI RES.      ROL A.P.            ROL MAT.             ROL. GOD.           ROL. RES.";
  const values = "                                                                                                                          16,51                8,56                7,95                              36,00                                 36,00";
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: {
      profile: { company: "G4 VIGILANZA" },
      payroll_items: [],
      leave: { ferie: { maturate: 10, godute: 2, residue: 8 } }
    },
    payrollPageTexts: [{ pageNumber: 2, text: header + "\n" + values }]
  });
  assert.equal(result.absences.leaveBalances.ferie.accrued, 10);
  assert.equal(result.g4LeaveBalanceExtraction.status, "extracted");
});


test("extracts Securpol vacation balances from the four-column payroll table", () => {
  const header = "                                                                                                                                                                             Residuo AP                 Maturato                                  Goduto                       Saldo";
  const row = "                                                                                                                       Ferie                                                 34,25000                   17,25000                                  13,00000                     38,50000        GG.";
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: { profile: { company: "SECURPOL SPA" }, payroll_items: [] },
    payrollPageTexts: [{ pageNumber: 3, text: "page 1\npage 2\n" + header + "\n" + row }]
  });
  assert.equal(result.securpolLeaveBalanceExtraction.status, "extracted");
  assert.equal(result.securpolLeaveBalanceExtraction.pageNumber, 3);
  assert.equal(result.absences.leaveBalances.ferie.opening, 34.25);
  assert.equal(result.absences.leaveBalances.ferie.accrued, 17.25);
  assert.equal(result.absences.leaveBalances.ferie.used, 13);
  assert.equal(result.absences.leaveBalances.ferie.residual, 38.5);
  assert.equal(result.absences.leaveBalances.ferie.unit, "days");
  assert.equal(result.absences.leaveBalances.ferie.balanceFormulaChecked, true);
  assert.equal(result.absences.leaveBalances.ferie.balanceFormulaStatus, "match");
  assert.equal(result.readiness.leaveBalancesRead, true);
});


test("calculates net through the period review only from complete explicit reviewed totals", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: { payroll_items: [] },
    netCalculationInput: {
      grossCashCompetences: 2200,
      nonTaxableReimbursements: 50,
      employeeSocialContributions: 202.18,
      irpefWithheld: 180,
      regionalAddizionaleWithheld: 25,
      municipalAddizionaleWithheld: 10,
      substituteTaxesWithheld: 15,
      otherWithholdings: 20,
      otherCredits: 5,
      advancesAlreadyPaid: 100,
      allPayrollRowsReviewed: true,
      duplicatesResolved: true
    }
  });
  assert.equal(result.netPayReview.netPay, 1702.82);
  assert.equal(result.netPayReview.status, "calculated-from-reviewed-explicit-amounts");
  assert.equal(result.readiness.netPayCalculated, true);
  assert.equal(result.readiness.monetaryComparisonPerformed, false);
});

test("keeps net unavailable when payroll rows or duplicates are not confirmed", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: { payroll_items: [] },
    netCalculationInput: {
      grossCashCompetences: 2200,
      nonTaxableReimbursements: 50,
      employeeSocialContributions: 202.18,
      irpefWithheld: 180,
      regionalAddizionaleWithheld: 25,
      municipalAddizionaleWithheld: 10,
      substituteTaxesWithheld: 15,
      otherWithholdings: 20,
      otherCredits: 5,
      advancesAlreadyPaid: 100,
      allPayrollRowsReviewed: false,
      duplicatesResolved: false
    }
  });
  assert.equal(result.netPayReview.netPay, null);
  assert.equal(result.netPayReview.status, "review-required");
  assert.equal(result.readiness.netPayCalculated, false);
  assert.ok(result.warnings.some(item => item.source === "calcolo aritmetico del netto"));
});

test("rejects incomplete explicit net inputs without assuming missing values are zero", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: { payroll_items: [] },
    netCalculationInput: {
      grossCashCompetences: 2200,
      nonTaxableReimbursements: 0,
      employeeSocialContributions: 0,
      irpefWithheld: 0,
      regionalAddizionaleWithheld: 0,
      substituteTaxesWithheld: 0,
      otherWithholdings: 0,
      otherCredits: 0,
      advancesAlreadyPaid: 0,
      allPayrollRowsReviewed: true,
      duplicatesResolved: true
    }
  });
  assert.equal(result.netPayReview.netPay, null);
  assert.equal(result.netPayReview.status, "invalid-explicit-net-input");
  assert.equal(result.readiness.netPayCalculated, false);
  assert.ok(result.warnings.some(item => item.source === "calcolo aritmetico del netto"));
});


test("builds monthly net from the classified Securpol ledger only with an explicit role map", () => {
  const netLedgerReview = {
    roleMap: {
      grossCashCompetences: ["ordinary-pay", "overtime-30"],
      nonTaxableReimbursements: [],
      employeeSocialContributions: ["ivs-employee-contribution"],
      irpefWithheld: ["net-irpef-withheld"],
      regionalAddizionaleWithheld: ["regional-additional-tax"],
      municipalAddizionaleWithheld: ["municipal-additional-tax"],
      substituteTaxesWithheld: [],
      otherWithholdings: [],
      otherCredits: [],
      advancesAlreadyPaid: []
    },
    excludedRoles: [],
    benefitTreatmentByRole: {},
    allPayrollRowsReviewed: true,
    duplicatesResolved: true
  };
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: {
      profile: { company: "SECURPOL SPA" },
      payroll_items: [
        { code: "Z00001", label: "Retribuzione", competence: "1.000,00" },
        { code: "Z40030", label: "Straordinario 30%", competence: "100,00" },
        { code: "Z00000", label: "Contributo IVS", withholding: "-100,00" },
        { code: "F03020", label: "Ritenute IRPEF", withholding: "-50,00" },
        { code: "F09110", label: "Addizionale regionale", withholding: "-10,00" },
        { code: "F09130", label: "Addizionale comunale", withholding: "-5,00" }
      ]
    },
    netLedgerReview
  });
  assert.equal(result.netLedgerBridge.status, "ready-for-net-calculation");
  assert.equal(result.netPayReview.netPay, 935);
  assert.equal(result.netPayReview.status, "calculated-from-reviewed-explicit-amounts");
  assert.equal(result.readiness.netPayCalculated, true);
});

test("blocks automatic net when a ledger role is not explicitly mapped", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: {
      profile: { company: "SECURPOL SPA" },
      payroll_items: [
        { code: "Z00001", label: "Retribuzione", competence: "1.000,00" },
        { code: "000293", label: "IND.LAV.DOMENICA", competence: "10,00" }
      ]
    },
    netLedgerReview: {
      roleMap: {
        grossCashCompetences: ["ordinary-pay"],
        nonTaxableReimbursements: [],
        employeeSocialContributions: [],
        irpefWithheld: [],
        regionalAddizionaleWithheld: [],
        municipalAddizionaleWithheld: [],
        substituteTaxesWithheld: [],
        otherWithholdings: [],
        otherCredits: [],
        advancesAlreadyPaid: []
      },
      excludedRoles: [],
      allPayrollRowsReviewed: true,
      duplicatesResolved: true
    }
  });
  assert.equal(result.netPayReview.netPay, null);
  assert.equal(result.netPayReview.status, "review-required");
  assert.ok(result.netPayReview.unresolved.some(item => item.includes("non mappata")));
  assert.equal(result.readiness.netPayCalculated, false);
});


test("connects resolved Securpol Sunday premium pricing to the mapped payroll amount", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: {
      profile: { company: "SECURPOL SPA" },
      payroll_items: [{
        code: "000293",
        label: "IND.LAV.DOMENICA",
        competence: "1,42",
        evidence: "000293 IND.LAV.DOMENICA 0,71000 2,00000 ORE 1,42"
      }]
    },
    premiumReviewInput: {
      section: "private-security",
      referenceDate: "2026-12-01",
      hourlyBaseRate: 10,
      groups: [{
        date: "2026-12-06",
        isSunday: true,
        quantities: { sunday_hourly_allowance: 2 }
      }],
      payrollRoleByCandidateCode: {
        sunday_hourly_allowance: "sunday-work-allowance"
      }
    }
  });

  assert.equal(result.premiumPayrollReview.status, "premium-review-complete");
  assert.equal(result.premiumPayrollReview.items[0].expectedAmount, 1.42);
  assert.equal(result.premiumPayrollReview.items[0].actualAmount, 1.42);
  assert.equal(result.premiumPayrollReview.items[0].difference, 0);
  assert.equal(result.premiumPayrollReview.items[0].status, "amount-match");
  assert.equal(result.readiness.premiumPayrollCompared, true);
  assert.equal(result.readiness.monetaryComparisonPerformed, true);
});

test("does not compare premium amounts when the payroll ledger flags duplicate evidence", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: { shifts: [] },
    payrollResult: {
      profile: { company: "SECURPOL SPA" },
      payroll_items: [ {
        code: "000293",
        label: "IND.LAV.DOMENICA",
        competence: "1,42",
        evidence: "000293 IND.LAV.DOMENICA 0,71000 2,00000 ORE 1,42"
      }, {
        code: "000293",
        label: "IND.LAV.DOMENICA",
        competence: "1,42",
        evidence: "000293 IND.LAV.DOMENICA 0,71000 2,00000 ORE 1,42"
      } ]
    },
    premiumReviewInput: {
      section: "private-security",
      referenceDate: "2026-12-01",
      groups: [{
        date: "2026-12-06",
        isSunday: true,
        quantities: { sunday_hourly_allowance: 2 }
      }],
      payrollRoleByCandidateCode: {
        sunday_hourly_allowance: "sunday-work-allowance"
      }
    }
  });
  assert.equal(result.premiumPayrollReview.items[0].actualAmount, null);
  assert.equal(result.premiumPayrollReview.items[0].status, "duplicate-payroll-evidence-review");
});


test("builds Sunday premium groups from real adapted shifts and maps the verified Securpol payroll role", () => {
  const result = reviewHv17PayrollPeriod({
    shiftResult: {
      shifts: [{
        date: "2026-12-06",
        type: "turno",
        post: "POSTO FISSO",
        start_time: "06:00",
        end_time: "08:00"
      }]
    },
    payrollResult: {
      profile: { company: "SECURPOL SPA" },
      payroll_items: [{
        code: "000293",
        label: "IND.LAV.DOMENICA",
        competence: "1,42",
        evidence: "000293 IND.LAV.DOMENICA 0,71000 2,00000 ORE 1,42"
      }]
    },
    premiumReviewInput: {
      autoBuildFromShifts: true,
      section: "private-security",
      referenceDate: "2026-12-01",
      nightWindowStart: "22:00",
      nightWindowEnd: "06:00"
    }
  });

  assert.equal(result.premiumShiftGrouping.groups.length, 1);
  assert.equal(result.premiumShiftGrouping.groups[0].quantities.sunday_hourly_allowance, 2);
  assert.equal(result.premiumPayrollReview.items[0].payrollRole, "sunday-work-allowance");
  assert.equal(result.premiumPayrollReview.items[0].expectedAmount, 1.42);
  assert.equal(result.premiumPayrollReview.items[0].actualAmount, 1.42);
  assert.equal(result.premiumPayrollReview.items[0].status, "amount-match");
  assert.equal(result.readiness.premiumShiftGroupsBuilt, true);
});
