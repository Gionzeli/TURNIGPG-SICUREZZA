import test from "node:test";
import assert from "node:assert/strict";
import { calculateMonthlyPayslipNet } from "../../src/payroll/payslip-net-calculation.js";

const complete = {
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
};

test("calculates monthly net only from explicit reviewed amounts", () => {
  const result = calculateMonthlyPayslipNet(complete);
  assert.equal(result.netPay, 1702.82);
  assert.equal(result.totalCredits, 55);
  assert.equal(result.totalDeductions, 552.18);
  assert.equal(result.status, "calculated-from-reviewed-explicit-amounts");
});

test("does not calculate net while payroll rows remain unreviewed", () => {
  const result = calculateMonthlyPayslipNet({
    ...complete,
    allPayrollRowsReviewed: false
  });
  assert.equal(result.netPay, null);
  assert.equal(result.status, "review-required");
  assert.match(result.unresolved[0], /non ancora tutte classificate/);
});

test("does not calculate net while duplicate candidates remain unresolved", () => {
  const result = calculateMonthlyPayslipNet({
    ...complete,
    duplicatesResolved: false
  });
  assert.equal(result.netPay, null);
  assert.equal(result.status, "review-required");
});

test("requires explicit zero values instead of assuming missing deductions are zero", () => {
  const incomplete = { ...complete };
  delete incomplete.municipalAddizionaleWithheld;
  assert.throws(() => calculateMonthlyPayslipNet(incomplete), /Addizionale comunale trattenuta/);
});

test("rejects negative values and missing completeness confirmations", () => {
  assert.throws(() => calculateMonthlyPayslipNet({
    ...complete,
    otherWithholdings: -1
  }), /Altre trattenute/);
  const missingConfirmation = { ...complete };
  delete missingConfirmation.duplicatesResolved;
  assert.throws(() => calculateMonthlyPayslipNet(missingConfirmation), /Conferme di completezza/);
});
