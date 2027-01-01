import test from "node:test";
import assert from "node:assert/strict";
import {
  HV17_GPG_BASE_PAY_COMPONENTS,
  HV17_GPG_SENIORITY_STEP_TABLE,
  calculateHv17GpgSenioritySteps,
  resolveHv17GpgAdditionalEdr,
  resolveHv17GpgBilateralAdditionalElement,
  makeSalaryComponent,
  parseItalianMoney,
  resolveSalaryReference,
  validateSalaryComponent
} from "../src/core/payroll/salary-reference.mjs";

const component = (overrides = {}) => ({
  id: "fixture-base-2026",
  ccnl: "HV17",
  section: "gpg",
  level: "4",
  code: "base_pay",
  amountCents: 150000,
  unit: "EUR_PER_MONTH",
  status: "source_verified",
  sourceType: "collective_agreement",
  effectiveFrom: "2026-01-01",
  effectiveTo: null,
  evidence: "Fixture di test: fonte contrattuale identificata",
  ...overrides
});

test("Italian euro amounts are parsed into integer cents", () => {
  assert.equal(parseItalianMoney("1.468,88 €"), 146888);
  assert.equal(parseItalianMoney("84,52"), 8452);
  assert.equal(parseItalianMoney(5.29), 529);
  assert.equal(parseItalianMoney("not-a-number"), null);
});

test("salary component requires explicit level, dates and evidence", () => {
  assert.deepEqual(validateSalaryComponent(component()), []);
  assert.ok(validateSalaryComponent(component({ level: "", evidence: "" })).length >= 2);
});

test("only exact CCNL, section, level and effective date are selected", () => {
  const result = resolveSalaryReference(
    { ccnl: "HV17", section: "gpg", level: "4", date: "2026-09-01" },
    [component(), component({ id: "other-section", section: "security", amountCents: 200000 })]
  );
  assert.equal(result.basePayCents, 150000);
  assert.equal(result.fixedMonthlyCents, 150000);
  assert.equal(result.status, "complete");
  assert.equal(result.canClaimContractualMinimum, true);
});

test("personal payslip observation can support an estimate but not a contractual-minimum claim", () => {
  const observed = component({
    status: "user_confirmed",
    sourceType: "payslip_observation",
    evidence: "Importo letto da cedolino di esempio"
  });
  const result = resolveSalaryReference({ section: "gpg", level: "4", date: "2026-09-01" }, [observed]);
  assert.equal(result.canUseAsEstimate, true);
  assert.equal(result.canClaimContractualMinimum, false);
});

test("pending component is never applied and leaves the reference partial", () => {
  const result = resolveSalaryReference(
    { section: "gpg", level: "4", date: "2026-09-01" },
    [component(), component({
      id: "pending-step", code: "seniority_step", amountCents: null,
      status: "pending_verification", sourceType: null, evidence: ""
    })]
  );
  assert.equal(result.fixedMonthlyCents, 150000);
  assert.equal(result.pendingComponents.length, 1);
  assert.equal(result.status, "partial");
});

test("older overlapping versions are resolved by latest effectiveFrom", () => {
  const old = component({ id: "old", amountCents: 140000, effectiveFrom: "2025-01-01", effectiveTo: null });
  const current = component({ id: "current", amountCents: 150000, effectiveFrom: "2026-01-01", effectiveTo: null });
  const result = resolveSalaryReference({ section: "gpg", level: "4", date: "2026-09-01" }, [old, current]);
  assert.equal(result.basePayCents, 150000);
});


test("a newer pending component blocks an older verified amount", () => {
  const older = component({ id: "verified-old", amountCents: 150000, effectiveFrom: "2025-01-01" });
  const newerPending = component({
    id: "pending-new", amountCents: null, status: "pending_verification",
    sourceType: null, evidence: "", effectiveFrom: "2026-07-01"
  });
  const result = resolveSalaryReference({ section: "gpg", level: "4", date: "2026-09-01" }, [older, newerPending]);
  assert.equal(result.basePayCents, null);
  assert.equal(result.fixedMonthlyCents, null);
  assert.equal(result.status, "incomplete");
  assert.equal(result.pendingComponents.length, 1);
});

test("makeSalaryComponent converts Italian formatted amounts and validates provenance", () => {
  const result = makeSalaryComponent({
    id: "new-base", ccnl: "HV17", section: "gpg", level: "4", code: "base_pay",
    amount: "1.500,00", status: "user_confirmed", sourceType: "payslip_observation",
    effectiveFrom: "2026-09-01", evidence: "Cedolino verificato dall'utente"
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.component.amountCents, 150000);
});


test("published HV17 GPG minimum table resolves the correct level-4 pay by effective date", () => {
  const april = resolveSalaryReference(
    { ccnl: "HV17", section: "gpg", level: "4", date: "2026-11-30" },
    HV17_GPG_BASE_PAY_COMPONENTS
  );
  assert.equal(april.basePayCents, 146888);
  assert.equal(april.canClaimContractualMinimum, true);

  const december = resolveSalaryReference(
    { ccnl: "HV17", section: "gpg", level: "4", date: "2026-12-01" },
    HV17_GPG_BASE_PAY_COMPONENTS
  );
  assert.equal(december.basePayCents, 152888);
  assert.equal(december.canClaimContractualMinimum, true);
});

test("HV17 GPG base table does not apply to other sections or outside its dates", () => {
  assert.equal(resolveSalaryReference(
    { ccnl: "HV17", section: "security", level: "4", date: "2026-12-15" },
    HV17_GPG_BASE_PAY_COMPONENTS
  ).basePayCents, null);
  assert.equal(resolveSalaryReference(
    { ccnl: "HV17", section: "gpg", level: "4", date: "2027-01-01" },
    HV17_GPG_BASE_PAY_COMPONENTS
  ).basePayCents, null);
});


test("HV17 GPG seniority step is a separate per-step value and needs explicit employee count", () => {
  assert.equal(HV17_GPG_SENIORITY_STEP_TABLE.maxSteps, 6);
  const level4 = calculateHv17GpgSenioritySteps({
    level: "4", steps: 3, date: "2026-12-01"
  });
  assert.equal(level4.amountPerStepCents, 2113);
  assert.equal(level4.totalMonthlyCents, 6339);
  assert.equal(level4.steps, 3);
  assert.equal(level4.employeeCountSource, "not_inferred");
});

test("HV17 GPG seniority steps reject unknown levels and impossible counts", () => {
  assert.throws(() => calculateHv17GpgSenioritySteps({
    level: "4", steps: 7, date: "2026-12-01"
  }), RangeError);
  assert.throws(() => calculateHv17GpgSenioritySteps({
    level: "D", steps: 2, date: "2026-12-01"
  }), TypeError);
  assert.throws(() => calculateHv17GpgSenioritySteps({
    level: "4", steps: 2, date: "not-a-date"
  }), TypeError);
});


test("HV17 GPG additional EDR is pending until the employer fund status is known", () => {
  const unknown = resolveHv17GpgAdditionalEdr({
    date: "2026-12-01", fasivContributionStatus: "unknown"
  });
  assert.equal(unknown.status, "pending_company_verification");
  assert.equal(unknown.amountCents, null);
  assert.equal(unknown.applies, null);
});

test("HV17 GPG additional EDR is excluded when employer contributions are regular", () => {
  const regular = resolveHv17GpgAdditionalEdr({
    date: "2026-12-01", fasivContributionStatus: true
  });
  assert.equal(regular.amountCents, 0);
  assert.equal(regular.applies, false);
});

test("HV17 GPG additional EDR is 30 euro only when employer contributions are not regular", () => {
  const irregular = resolveHv17GpgAdditionalEdr({
    date: "2026-12-01", fasivContributionStatus: false
  });
  assert.equal(irregular.amountCents, 3000);
  assert.equal(irregular.applies, true);
});

test("HV17 GPG additional EDR rejects missing status and dates outside reference validity", () => {
  assert.throws(() => resolveHv17GpgAdditionalEdr({
    date: "2026-12-01"
  }), TypeError);
  const outside = resolveHv17GpgAdditionalEdr({
    date: "2027-01-01", fasivContributionStatus: "unknown"
  });
  assert.equal(outside.status, "outside_reference_period");
  assert.equal(outside.amountCents, null);
});


test("HV17 bilateral additional element is pending until employer payment status is verified", () => {
  const result = resolveHv17GpgBilateralAdditionalElement({
    date: "2026-12-01", bilateralContributionStatus: "unknown"
  });
  assert.equal(result.status, "pending_company_verification");
  assert.equal(result.amountCents, null);
});

test("HV17 bilateral additional element is excluded when contributions are paid", () => {
  const result = resolveHv17GpgBilateralAdditionalElement({
    date: "2026-12-01", bilateralContributionStatus: true
  });
  assert.equal(result.amountCents, 0);
  assert.equal(result.applies, false);
});

test("HV17 bilateral additional element is 0.30% of separate base pay and contingency only", () => {
  const result = resolveHv17GpgBilateralAdditionalElement({
    date: "2026-12-01",
    bilateralContributionStatus: false,
    basePayCents: 120000,
    contingencyCents: 30000
  });
  assert.equal(result.calculationBaseCents, 150000);
  assert.equal(result.amountCents, 450);
  assert.equal(result.nonAbsorbable, true);
  assert.equal(result.includedInActualPay, true);
});

test("HV17 bilateral additional element never substitutes consolidated pay for missing components", () => {
  const result = resolveHv17GpgBilateralAdditionalElement({
    date: "2026-12-01", bilateralContributionStatus: false,
    basePayCents: 150000
  });
  assert.equal(result.status, "pending_salary_basis_verification");
  assert.equal(result.amountCents, null);
});

test("HV17 bilateral additional element rejects invalid status and dates outside validity", () => {
  assert.throws(() => resolveHv17GpgBilateralAdditionalElement({
    date: "2026-12-01"
  }), TypeError);
  const outside = resolveHv17GpgBilateralAdditionalElement({
    date: "2027-01-01", bilateralContributionStatus: "unknown"
  });
  assert.equal(outside.status, "outside_reference_period");
});
