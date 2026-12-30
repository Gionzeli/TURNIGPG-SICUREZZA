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


test("fills missing archived tax rows from same-month legacy data without replacing archived amounts", () => {
  const result = selectConsultantPayrollMonthSupplements({
    archivedPayroll: { localTaxes: [{ code: "F09110", label: "Addizionale regionale", amount: 33.75 }] },
    legacyMatches: true,
    legacyExtra: { payrollLocalTaxes: [
      { code: "F09110", label: "Addizionale regionale", amount: 999 },
      { code: "F09130", label: "Addizionale comunale", amount: 13.54 },
      { code: "F09140", label: "Acconto addizionale comunale", amount: 6.76 },
      { code: "9121", label: "Addizionale provinciale", amount: 3.5 }
    ] }
  });
  assert.deepEqual(result.localTaxes.map(item => item.amount), [33.75, 13.54, 6.76, 3.5]);
});

test("does not use legacy tax rows when their competence does not match", () => {
  const result = selectConsultantPayrollMonthSupplements({
    archivedPayroll: { localTaxes: [] },
    legacyMatches: false,
    legacyExtra: { payrollLocalTaxes: [{ code: "F09110", amount: 33.75 }] }
  });
  assert.deepEqual(result.localTaxes, []);
});
