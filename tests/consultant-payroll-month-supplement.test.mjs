import test from "node:test";
import assert from "node:assert/strict";
import { selectConsultantPayrollMonthSupplements } from "../src/core/payroll/consultant-payroll-month-supplement.mjs";

test("uses supplements from the archived payslip selected for the competence", () => {
  const result = selectConsultantPayrollMonthSupplements({
    archivedPayroll: { localTaxes: [{ label: "Addizionale Puglia", amount: 67.49 }], leave: { ferie: { residue: 12 } } },
    legacyMatches: true,
    legacyExtra: { payrollLocalTaxes: [{ label: "Wrong month" }], leavePayslip: { ferie: { residue: 99 } } }
  });
  assert.equal(result.localTaxes[0].amount, 67.49);
  assert.equal(result.leave.ferie.residue, 12);
});

test("never leaks current-month supplements into another archived competence", () => {
  const result = selectConsultantPayrollMonthSupplements({
    archivedPayroll: null,
    legacyMatches: false,
    legacyExtra: { payrollLocalTaxes: [{ label: "Current month" }], leavePayslip: { ferie: { residue: 99 } } }
  });
  assert.deepEqual(result, { localTaxes: [], leave: null });
});

test("uses legacy supplements only when the legacy payroll month matches", () => {
  const result = selectConsultantPayrollMonthSupplements({
    archivedPayroll: null,
    legacyMatches: true,
    legacyExtra: { payrollLocalTaxes: [{ label: "September" }], leavePayslip: { ferie: { residue: 12 } } }
  });
  assert.equal(result.localTaxes[0].label, "September");
  assert.equal(result.leave.ferie.residue, 12);
});

test("reads archived local taxes using the PDF reader snake_case field", () => {
  const result = selectConsultantPayrollMonthSupplements({
    archivedPayroll: { local_taxes: [{ label: "Addizionale Puglia", amount: 67.49 }] }
  });
  assert.equal(result.localTaxes[0].amount, 67.49);
});
