import test from "node:test";
import assert from "node:assert/strict";
import { normalizePayrollLine, reconcilePayslip } from "../src/core/payroll/payroll-ledger.mjs";
import { reconcilePayrollQuantityEvidence } from "../src/core/payroll/payroll-quantity-evidence.mjs";
import { reconcileWorkedRestQuantityEvidence } from "../src/core/payroll/payroll-rest-quantity-evidence.mjs";

test("net reconciliation uses official totals and rounding in cents", () => {
  const result = reconcilePayslip({
    summary: { grossCompetence: "2.000,00", totalWithholding: "500,00", rounding: "0,50", netPay: "1.500,50" }
  });
  assert.equal(result.status, "balanced");
  assert.equal(result.arithmetic.expectedNet, 1500.5);
  assert.equal(result.arithmetic.difference, 0);
});

test("Securpol November totals reconcile when archived rounding is re-extracted", () => {
  const result = reconcilePayslip({
    summary: { grossCompetence: "3.042,21", totalWithholding: "905,66", rounding: "0,45", netPay: "2.137,00" }
  });
  assert.equal(result.status, "balanced");
  assert.equal(result.arithmetic.status, "balanced");
  assert.equal(result.arithmetic.expectedNet, 2137);
  assert.equal(result.arithmetic.difference, 0);
});

test("tax bases, deductions and meal benefits remain separate from totals", () => {
  const result = reconcilePayslip({
    summary: { grossCompetence: 1000, totalWithholding: 200, netPay: 800 },
    lines: [
      { label: "Retribuzione", competence: 1000 },
      { label: "Imponibile INPS", tax_base: 1000 },
      { label: "Detrazioni lavoro dipendente", tax_deduction: 100 },
      { label: "Buoni pasto", benefit: 50 }
    ]
  });
  assert.equal(result.status, "balanced");
  assert.deepEqual(result.nonAdditiveFields.benefits, [{ id: "line-4", amount: 50 }]);
  assert.equal(result.detail.status, "not_checked");
});

test("detail lines are compared only when explicitly declared detail-only", () => {
  const summary = { grossCompetence: 1000, totalWithholding: 200, netPay: 800 };
  const lines = [
    { label: "Paga ordinaria", competence: 700 },
    { label: "Straordinario", competence: 300 },
    { label: "INPS", withholding: 200 }
  ];
  const checked = reconcilePayslip({ summary, lines, lineItemsAreDetailOnly: true });
  assert.equal(checked.detail.status, "balanced");
  const notChecked = reconcilePayslip({ summary, lines, lineItemsAreDetailOnly: false });
  assert.equal(notChecked.detail.status, "not_checked");
});

test("net mismatch is reported and never auto-corrected", () => {
  const result = reconcilePayslip({
    summary: { grossCompetence: 1000, totalWithholding: 200, rounding: 0.5, netPay: 799 }
  });
  assert.equal(result.status, "attention");
  assert.equal(result.arithmetic.status, "mismatch");
  assert.equal(result.arithmetic.difference, -1.5);
  assert.equal(result.totals.netPay, 799);
});

test("potential duplicates are flagged but both rows are retained", () => {
  const result = reconcilePayslip({
    lines: [
      { label: "Straordinario 30%", code: "OT30", competence: 120 },
      { label: "Straordinario 30%", code: "OT30", competence: 120 }
    ]
  });
  assert.equal(result.possibleDuplicates.length, 1);
  assert.equal(result.lineCount, 2);
});

test("line normalization keeps tax base separate from withholding", () => {
  const result = normalizePayrollLine({
    label: "IVS", tax_base: "2.234,00", withholding: "205,31"
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.line.taxBaseCents, 223400);
  assert.equal(result.line.withholdingCents, 20531);
});


test("a line without a label is rejected rather than silently imported", () => {
  const result = normalizePayrollLine({ competence: 100 });
  assert.equal(result.line, null);
  assert.deepEqual(result.errors, ["label is required"]);
});


test("normalization retains quantity, calculation base, rate and page references", () => {
  const result = normalizePayrollLine({
    label: "Straordinario domenicale",
    quantity: "4,00",
    base: "11,24072",
    rate: "50%",
    source_page: 2,
    source_line: 18,
    original_text: "8016 STRAO. DOMEN./FEST. 50% 4,00 11,24072 44,96"
  });
  assert.equal(result.line.quantity, "4,00");
  assert.equal(result.line.calculationBase, "11,24072");
  assert.equal(result.line.rate, "50%");
  assert.equal(result.line.sourcePage, 2);
  assert.equal(result.line.sourceLine, 18);
  assert.match(result.line.originalText, /11,24072/);
});


test("includes only explicitly identified net additions outside gross pay", () => {
  const result = reconcilePayslip({
    summary: { grossCompetence: 1600.00, totalWithholding: 300.00, rounding: 0.50, netPay: 1357 },
    lines: [
      { label: "Somma integrativa", net_addition: 56.50 },
      { label: "Imponibile fiscale", tax_base: 1183.93 }
    ]
  });
  assert.equal(result.arithmetic.status, "balanced");
  assert.equal(result.arithmetic.expectedNet, 1357);
  assert.equal(result.totals.netAdditions, 56.50);
});


test("flags overtime quantity difference against shift and attendance evidence", () => {
  const result = reconcilePayrollQuantityEvidence({
    scheduleSystem: "6+1+1",
    payrollLines: [{ label: "Straordinario 30%", quantity: "40,50000", unit: "ORE" }],
    overtimeAnalysis: { status: "analysis_only", totalCandidateMinutes: 39 * 60 + 45 },
    attendance: { totals: { straordinario: 40.5 } }
  });
  assert.equal(result.status, "review");
  assert.equal(result.shiftCandidateHours, 39.75);
  assert.equal(result.payslipOvertimeHours, 40.5);
  assert.equal(result.attendanceOvertimeHours, 40.5);
  assert.equal(result.differences.shiftVsPayslipMinutes, -45);
  assert.equal(result.differences.payslipVsAttendanceMinutes, 0);
});

test("does not compare overtime without explicit 6+1+1 schedule or printed hours unit", () => {
  const notSelected = reconcilePayrollQuantityEvidence({
    payrollLines: [{ label: "Straordinario", quantity: "8,00", unit: "ORE" }],
    overtimeAnalysis: { status: "analysis_only", totalCandidateMinutes: 480 }
  });
  assert.equal(notSelected.status, "not_applicable");
  const unknownUnit = reconcilePayrollQuantityEvidence({
    scheduleSystem: "6+1+1",
    payrollLines: [{ label: "Straordinario", quantity: "8,00", unit: null }],
    overtimeAnalysis: { status: "analysis_only", totalCandidateMinutes: 480 }
  });
  assert.equal(unknownUnit.status, "paid_quantity_incomplete");
});


test("keeps aggregated paid non-goduti days unattributed without inventing shift dates", () => {
  const result = reconcileWorkedRestQuantityEvidence({
    payrollLines: [{ label: "RIPOSI NON GODUTI 40%", quantity: "2,00000", unit: "GG", competence: 167.29 }],
    shifts: [
      { date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00" },
      { date: "2026-09-19", type: "riposo_compensativo", rest_role: "compensatory_rest" }
    ]
  });
  assert.equal(result.status, "attribution_unavailable");
  assert.equal(result.paidDays, 2);
  assert.equal(result.explicitWorkedRestDays, 0);
  assert.deepEqual(result.explicitWorkedRestDates, []);
});

test("matches only explicitly labeled worked weekly and compensatory rest dates", () => {
  const result = reconcileWorkedRestQuantityEvidence({
    payrollLines: [{ label: "Riposi non goduti", quantity: "2,00", unit: "GG" }],
    shifts: [
      { date: "2026-09-10", type: "riposo_lavorato", rest_role: "weekly_rest" },
      { date: "2026-09-19", type: "riposo_compensativo_lavorato", rest_role: "compensatory_rest" }
    ]
  });
  assert.equal(result.status, "matched");
  assert.deepEqual(result.explicitWorkedRestDates, ["2026-09-10", "2026-09-19"]);
});
