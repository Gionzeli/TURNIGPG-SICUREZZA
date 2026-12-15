import test from "node:test";
import assert from "node:assert/strict";
import { summarizePayrollWithholdings } from "../src/core/payroll/payroll-tax-summary.mjs";

test("separates INPS, IRPEF and regional/municipal/provincial taxes from other deductions", () => {
  const result = summarizePayrollWithholdings([
    { code: "INPS", label: "Contributi INPS", withholding: 100.25 },
    { label: "IRPEF netta", withholding: 80 },
    { code: "F09110", label: "Addizionale regionale", withholding: 12.5 },
    { code: "F09130", label: "Addizionale comunale saldo", withholding: 4.25 },
    { label: "Addizionale provinciale", withholding: 1.5 },
    { label: "Trattenuta sindacale", withholding: 3 },
    { label: "Imponibile INPS", tax_base: 2000, withholding: null }
  ]);
  assert.equal(result.inps.total, 100.25);
  assert.equal(result.irpef.total, 80);
  assert.equal(result.regional.total, 12.5);
  assert.equal(result.municipal.total, 4.25);
  assert.equal(result.provincial.total, 1.5);
  assert.equal(result.other.total, 3);
  assert.equal(result.totalClassified, 201.5);
  assert.equal(result.inps.count, 1);
});

test("does not turn tax bases or negative adjustments into withholding", () => {
  const result = summarizePayrollWithholdings([
    { label: "Imponibile IRPEF", withholding: null, tax_base: 1700 },
    { label: "Conguaglio", withholding: -10 }
  ]);
  assert.equal(result.totalClassified, 0);
  assert.equal(result.irpef.total, 0);
});
