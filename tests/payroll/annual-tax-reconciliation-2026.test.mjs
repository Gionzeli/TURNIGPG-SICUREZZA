import test from "node:test";
import assert from "node:assert/strict";
import { reconcileAnnualPayrollSettlement2026 } from "../../src/payroll/annual-tax-reconciliation-2026.js";

const base = {
  grossIrpefBeforeDeductions: 7000,
  employeeWorkTaxDeduction: 1900,
  additionalEmployeeTaxDeduction: 1000,
  otherAdmittedTaxCredits: 300,
  expectedRegionalAddizionale: 500,
  expectedMunicipalAddizionale: 200,
  expectedEmployeeSocialContribution: 2500,
  expectedSubstituteTaxes: 100,
  treatmentIntegrativoEntitlement: 1200,
  withheldIrpef: 3800,
  withheldRegionalAddizionale: 450,
  withheldMunicipalAddizionale: 200,
  withheldEmployeeSocialContribution: 2500,
  withheldSubstituteTaxes: 100,
  treatmentIntegrativoAlreadyPaid: 900
};

test("reconciles annual IRPEF after explicit work and other tax credits", () => {
  const result = reconcileAnnualPayrollSettlement2026(base);
  assert.equal(result.irpef.netExpected, 3800);
  assert.equal(result.irpef.balance, 0);
});

test("separates regional and municipal addizionale balances", () => {
  const result = reconcileAnnualPayrollSettlement2026(base);
  assert.equal(result.regionalAddizionale.additionalDue, 50);
  assert.equal(result.municipalAddizionale.balance, 0);
});

test("reconciles INPS and substitute taxes independently", () => {
  const result = reconcileAnnualPayrollSettlement2026({
    ...base,
    withheldEmployeeSocialContribution: 2400,
    withheldSubstituteTaxes: 120
  });
  assert.equal(result.employeeSocialContribution.additionalDue, 100);
  assert.equal(result.substituteTaxes.credit, 20);
});

test("treatment integrativo due reduces the total amount still due", () => {
  const result = reconcileAnnualPayrollSettlement2026(base);
  assert.equal(result.trattamentoIntegrativo.creditToWorker, 300);
  assert.equal(result.trattamentoIntegrativo.amountPotentiallyToRecover, 0);
  assert.equal(result.totalBalance.amount, -250);
  assert.equal(result.totalBalance.credit, 250);
});

test("does not produce a final net-pay amount", () => {
  const result = reconcileAnnualPayrollSettlement2026(base);
  assert.equal(result.finalNetPay, null);
  assert.equal(result.status, "annual-reconciliation-only");
});

test("caps IRPEF after deductions and credits at zero", () => {
  const result = reconcileAnnualPayrollSettlement2026({
    ...base,
    grossIrpefBeforeDeductions: 1000
  });
  assert.equal(result.irpef.netExpected, 0);
});

test("rejects missing expected and withheld values rather than guessing", () => {
  const incomplete = { ...base };
  delete incomplete.expectedMunicipalAddizionale;
  assert.throws(() => reconcileAnnualPayrollSettlement2026(incomplete), /Addizionale comunale attesa/);
});

test("rejects negative monetary values", () => {
  assert.throws(() => reconcileAnnualPayrollSettlement2026({
    ...base,
    withheldIrpef: -1
  }), /IRPEF trattenuta/);
});


test("treatment integrativo already paid above entitlement is a potential recovery, not tax due", () => {
  const result = reconcileAnnualPayrollSettlement2026({
    ...base,
    treatmentIntegrativoEntitlement: 600,
    treatmentIntegrativoAlreadyPaid: 900
  });
  assert.equal(result.trattamentoIntegrativo.creditToWorker, 0);
  assert.equal(result.trattamentoIntegrativo.amountPotentiallyToRecover, 300);
  assert.equal(result.trattamentoIntegrativo.recoveryRequiresWithholdingAndStatutoryChecks, true);
  // A possible TI recovery is not automatically included as tax debt.
  assert.equal(result.totalBalance.amount, 50);
  assert.equal(result.totalBalance.additionalDue, 50);
  assert.equal(result.totalBalance.credit, 0);
});
