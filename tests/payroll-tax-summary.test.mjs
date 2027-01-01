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

test("parses Italian-formatted amounts and compares detail with official total", () => {
  const result = summarizePayrollWithholdings([
    { label: "Contributi INPS", withholding: "1.234,56" },
    { label: "IRPEF netta", withholding: "200,00" }
  ], "1.434,56");
  assert.equal(result.inps.total, 1234.56);
  assert.equal(result.irpef.total, 200);
  assert.equal(result.totalClassified, 1434.56);
  assert.equal(result.officialTotal, 1434.56);
  assert.equal(result.differenceFromOfficial, 0);
  assert.equal(result.reconciliationStatus, "matched");
});

test("flags incomplete recognized detail without changing official totals", () => {
  const result = summarizePayrollWithholdings([
    { label: "INPS", withholding: 100 },
    { label: "IRPEF", withholding: 50 }
  ], 200);
  assert.equal(result.differenceFromOfficial, -50);
  assert.equal(result.reconciliationStatus, "detail_difference");
});


test("keeps negative conguagli visible without counting them as positive deductions", () => {
  const result = summarizePayrollWithholdings([
    { code: "INPS", label: "Contributi INPS", withholding: 100 },
    { label: "Conguaglio IRPEF a credito", withholding: -25 },
    { label: "Trattenuta sindacale", withholding: 0 }
  ], 100);
  assert.equal(result.totalClassified, 100);
  assert.equal(result.positiveWithholdingLineCount, 1);
  assert.equal(result.nonDeductionAdjustments.length, 2);
  assert.equal(result.nonDeductionAdjustments[0].amount, -25);
  assert.equal(result.reconciliationStatus, "matched");
});

test("does not report a false zero-total match when no positive withholding detail was read", () => {
  const result = summarizePayrollWithholdings([
    { label: "Conguaglio a credito", withholding: -10 },
    { label: "Imponibile INPS", tax_base: 1800, withholding: null }
  ], 150);
  assert.equal(result.totalClassified, 0);
  assert.equal(result.reconciliationStatus, "detail_missing");
  assert.equal(result.positiveWithholdingLineCount, 0);
});

test("flags unreadable withholding values as incomplete detail", () => {
  const result = summarizePayrollWithholdings([
    { label: "Contributi INPS", withholding: 100 },
    { label: "IRPEF", withholding: "non leggibile" }
  ], 150);
  assert.equal(result.reconciliationStatus, "detail_incomplete");
  assert.equal(result.unreadableWithholdingLineCount, 1);
});


test("Securpol September keeps meal vouchers and COASCO figurative amount outside cash deductions", () => {
  const result = summarizePayrollWithholdings([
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
    { code: "F09140", label: "Acconto addizionale comunale", withholding: 6.76 }
  ], 592.00);
  assert.equal(result.totalClassified, 592.00);
  assert.equal(result.differenceFromOfficial, 0);
  assert.equal(result.prior_month_rounding.total, 0.71);
  assert.equal(result.prior_month_rounding.count, 1);
  assert.equal(result.nonCashItems.length, 2);
  assert.deepEqual(result.nonCashItems.map(item => item.amount), [68.77, 1468.88]);
  assert.equal(result.substitute_tax.total, 3.39);
  assert.equal(result.substitute_tax.count, 1);
  assert.equal(result.inps.total, 205.31);
  assert.equal(result.inps.count, 1);
  assert.equal(result.other_contributions.total, 14.14);
  assert.equal(result.salary_assignment.total, 64.00);
  assert.equal(result.other.total, 14.69);
  assert.equal(result.reconciliationStatus, "matched");
});


test("keeps substitute tax separate from ordinary IRPEF and other deductions", () => {
  const result = summarizePayrollWithholdings([
    { code: "F03020", label: "Ritenute IRPEF", withholding: "235,71" },
    { code: "F03326", label: "Imposta sostitutiva L.199/25 c10", withholding: "3,39" },
    { label: "Trattenuta sindacale", withholding: "14,69" }
  ]);
  assert.equal(result.irpef.total, 235.71);
  assert.equal(result.substitute_tax.total, 3.39);
  assert.equal(result.other.total, 14.69);
  assert.equal(result.totalClassified, 253.79);
});


test("classifies abbreviated regional, municipal and provincial addizionali by their printed labels", () => {
  const result = summarizePayrollWithholdings([
    { label: "RATA ADDIZ.REGIONALE A.P.", withholding: "26,27" },
    { label: "RATA ADD.COMUNALE A.P.", withholding: "10,74" },
    { label: "ADDIZ.PROV. SALDO", withholding: "3,50" }
  ]);
  assert.equal(result.regional.lines[0].amount, 26.27);
  assert.equal(result.municipal.lines[0].amount, 10.74);
  assert.equal(result.provincial.lines[0].amount, 3.50);
  assert.equal(result.other.count, 0);
});
