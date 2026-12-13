import test from "node:test";
import assert from "node:assert/strict";
import { calculateEmployerLaborCost2026 } from "../../src/payroll/employer-labor-cost-2026.js";

const inpsContributionResult = {
  taxYear: 2026,
  payrollPeriod: { id: "2026-12" },
  employeeContributionWithheld: 137.85,
  employerContributionsNet: 307.15,
  employerContributionsGross: 357.15,
  employerCreditsTotal: 50,
  employerCredits: [{ code: "INPS-ESONERO", amount: 50 }],
  status: "calculated-from-explicit-verified-rates-and-bases"
};

const base = {
  referenceDate: "2026-12-01",
  payrollPeriodId: "2026-12",
  grossPayrollAmount: 1800,
  grossPayrollScope: "Retribuzione lorda mensile; ratei separati",
  inpsContributionResult,
  employerCostItems: [
    { code: "TFR", type: "tfr_accrual", label: "Accantonamento TFR", amount: 133.33, source: "Calcolo TFR verificato per il periodo", rulesVerified: true },
    { code: "INAIL", type: "inail", label: "Premio INAIL", amount: 25, source: "Tasso e PAT aziendale verificati", rulesVerified: true },
    { code: "13A", type: "thirteenth_accrual", label: "Rateo tredicesima", amount: 150, source: "Rateo contrattuale verificato", rulesVerified: true },
    { code: "14A", type: "fourteenth_accrual", label: "Rateo quattordicesima", amount: 150, source: "Rateo contrattuale verificato", rulesVerified: true }
  ],
  otherEmployerCredits: []
};

test("estimates employer cost using employer INPS only, excluding employee withholding", () => {
  const result = calculateEmployerLaborCost2026(base);
  assert.equal(result.employerInpsContributions, 307.15);
  assert.equal(result.employeeInpsWithheldExcludedFromEmployerCost, 137.85);
  assert.equal(result.otherEmployerCostsTotal, 458.33);
  assert.equal(result.employerCostBeforeOtherCredits, 2565.48);
  assert.equal(result.estimatedEmployerLaborCost, 2565.48);
});

test("applies explicit employer credits without changing worker INPS", () => {
  const result = calculateEmployerLaborCost2026({
    ...base,
    otherEmployerCredits: [{
      code: "CREDITO",
      label: "Credito aziendale ammesso",
      amount: 100,
      source: "Provvedimento individuale verificato",
      rulesVerified: true
    }]
  });
  assert.equal(result.employeeInpsWithheldExcludedFromEmployerCost, 137.85);
  assert.equal(result.otherEmployerCreditsTotal, 100);
  assert.equal(result.estimatedEmployerLaborCost, 2465.48);
});

test("requires explicit verified INPS and employer cost items", () => {
  assert.throws(() => calculateEmployerLaborCost2026({
    ...base,
    inpsContributionResult: null
  }), /INPS 2026 non valido/);
  const invalid = structuredClone(base);
  invalid.employerCostItems[0].rulesVerified = false;
  assert.throws(() => calculateEmployerLaborCost2026(invalid), /non verificata/);
});

test("rejects duplicated, unknown or unverified cost items", () => {
  const duplicate = structuredClone(base);
  duplicate.employerCostItems.push({ ...duplicate.employerCostItems[0] });
  assert.throws(() => calculateEmployerLaborCost2026(duplicate), /duplicata/);
  const unknown = structuredClone(base);
  unknown.employerCostItems[0].type = "employee_inps";
  assert.throws(() => calculateEmployerLaborCost2026(unknown), /Tipo costo non riconosciuto/);
});

test("rejects INPS results calculated for a different payroll month", () => {
  assert.throws(() => calculateEmployerLaborCost2026({
    ...base,
    inpsContributionResult: {
      ...inpsContributionResult,
      payrollPeriod: { id: "2026-11" }
    }
  }), /periodo del calcolo INPS deve coincidere/);
});

test("rejects an INPS credit entered a second time as another employer credit", () => {
  assert.throws(() => calculateEmployerLaborCost2026({
    ...base,
    otherEmployerCredits: [{
      code: "INPS-ESONERO",
      label: "Esonero già conteggiato in INPS",
      amount: 50,
      source: "Fonte verificata",
      rulesVerified: true
    }]
  }), /Credito già applicato nel calcolo INPS/);
});

test("marks the estimate incomplete when mandatory TFR or INAIL cost items are absent", () => {
  const missingInail = structuredClone(base);
  missingInail.employerCostItems = missingInail.employerCostItems.filter(item => item.type !== "inail");
  const inailResult = calculateEmployerLaborCost2026(missingInail);
  assert.equal(inailResult.estimateCompleteness, "incomplete-missing-required-cost-items");
  assert.deepEqual(inailResult.missingRequiredCostTypes, ["inail"]);

  const missingTfr = structuredClone(base);
  missingTfr.employerCostItems = missingTfr.employerCostItems.filter(item => item.type !== "tfr_accrual");
  const tfrResult = calculateEmployerLaborCost2026(missingTfr);
  assert.deepEqual(tfrResult.missingRequiredCostTypes, ["tfr_accrual"]);
});

test("accepts an explicit zero amount for a mandatory cost component", () => {
  const result = calculateEmployerLaborCost2026({
    ...base,
    employerCostItems: base.employerCostItems.map(item =>
      item.type === "inail" ? { ...item, amount: 0 } : item
    )
  });
  assert.equal(result.estimateCompleteness, "complete-required-cost-items");
  assert.deepEqual(result.missingRequiredCostTypes, []);
});

test("requires explicit period scope and valid date", () => {
  assert.throws(() => calculateEmployerLaborCost2026({
    ...base,
    grossPayrollScope: ""
  }), /Perimetro della retribuzione lorda/);
  assert.throws(() => calculateEmployerLaborCost2026({
    ...base,
    referenceDate: "2025-12-01"
  }), /accetta date dal 2026/);
});
