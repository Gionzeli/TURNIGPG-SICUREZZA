import test from "node:test";
import assert from "node:assert/strict";
import { aggregateAnnualEmployerLaborCost2026 } from "../../src/payroll/annual-employer-labor-cost-2026.js";

function month(periodId, overrides = {}) {
  const monthNumber = Number(periodId.slice(-2));
  return {
    taxYear: 2026,
    referenceDate: periodId + "-01",
    payrollPeriodId: periodId,
    grossPayrollScope: "Retribuzione lorda mensile; ratei separati",
    grossPayrollAmount: 1800,
    employerInpsContributions: 307.15,
    inpsEmployerContributionsGross: 357.15,
    inpsEmployerCreditsApplied: 50,
    employeeInpsWithheldExcludedFromEmployerCost: 137.85,
    otherEmployerCosts: [
      { code: "TFR", type: "tfr_accrual", label: "Accantonamento TFR", amount: 133.33 },
      { code: "INAIL", type: "inail", label: "Premio INAIL", amount: 25 }
    ],
    otherEmployerCostsTotal: 158.33,
    otherEmployerCredits: [
      { code: "AGEV-1", label: "Credito aziendale", amount: 10 }
    ],
    otherEmployerCreditsTotal: 10,
    requiredEmployerCostTypes: ["tfr_accrual", "inail"],
    missingRequiredCostTypes: [],
    estimateCompleteness: "complete-required-cost-items",
    employerCostBeforeOtherCredits: 2265.48,
    estimatedEmployerLaborCost: 2255.48,
    status: "estimated-from-explicit-verified-cost-items",
    ...overrides
  };
}

const allMonths = () => Array.from({ length: 12 }, (_, i) =>
  month("2026-" + String(i + 1).padStart(2, "0"))
);

test("aggregates all 12 months into a complete 2026 employer-cost estimate", () => {
  const result = aggregateAnnualEmployerLaborCost2026({ monthlyResults: allMonths() });
  assert.equal(result.completeYear, true);
  assert.equal(result.periodsCount, 12);
  assert.equal(result.status, "complete-year-employer-cost-estimate");
  assert.equal(result.totals.grossPayrollAmount, 21600);
  assert.equal(result.totals.employerInpsContributionsNet, 3685.8);
  assert.equal(result.totals.employerInpsContributionsGross, 4285.8);
  assert.equal(result.totals.inpsEmployerCreditsApplied, 600);
  assert.equal(result.totals.employeeInpsWithheldExcludedFromEmployerCost, 1654.2);
  assert.equal(result.totals.otherEmployerCostsTotal, 1899.96);
  assert.equal(result.totals.otherEmployerCreditsTotal, 120);
  assert.equal(result.totals.employerCostBeforeOtherCredits, 27185.76);
  assert.equal(result.totals.estimatedEmployerLaborCost, 27065.76);
});

test("does not subtract INPS employer credits twice", () => {
  const result = aggregateAnnualEmployerLaborCost2026({
    monthlyResults: [month("2026-01")]
  });
  assert.equal(result.totals.employerInpsContributionsNet, 307.15);
  assert.equal(result.totals.inpsEmployerCreditsApplied, 50);
  assert.equal(result.totals.estimatedEmployerLaborCost, 2255.48);
});

test("marks a year with missing months as partial and lists the missing periods", () => {
  const result = aggregateAnnualEmployerLaborCost2026({
    monthlyResults: [month("2026-01"), month("2026-02"), month("2026-03")]
  });
  assert.equal(result.completeYear, false);
  assert.equal(result.status, "partial-year-employer-cost-estimate");
  assert.deepEqual(result.missingMonths, [
    "2026-04", "2026-05", "2026-06", "2026-07", "2026-08",
    "2026-09", "2026-10", "2026-11", "2026-12"
  ]);
});

test("does not call a full calendar year complete when a mandatory cost item is missing", () => {
  const result = aggregateAnnualEmployerLaborCost2026({
    monthlyResults: allMonths().map((item, index) => index === 4
      ? month("2026-05", {
          otherEmployerCosts: [
            { code: "TFR", type: "tfr_accrual", label: "Accantonamento TFR", amount: 133.33 }
          ],
          otherEmployerCostsTotal: 133.33,
          employerCostBeforeOtherCredits: 2240.48,
          estimatedEmployerLaborCost: 2230.48,
          missingRequiredCostTypes: ["inail"],
          estimateCompleteness: "incomplete-missing-required-cost-items"
        })
      : item)
  });
  assert.equal(result.calendarYearComplete, true);
  assert.equal(result.costComponentsComplete, false);
  assert.equal(result.completeYear, false);
  assert.equal(result.status, "incomplete-year-cost-components-missing");
  assert.deepEqual(result.missingCostComponents, [{
    payrollPeriodId: "2026-05",
    missingTypes: ["inail"]
  }]);
});

test("rejects duplicated months", () => {
  assert.throws(() => aggregateAnnualEmployerLaborCost2026({
    monthlyResults: [month("2026-01"), month("2026-01")]
  }), /Periodo mensile duplicato/);
});

test("rejects an invalid or mismatched period and unverified monthly result", () => {
  assert.throws(() => aggregateAnnualEmployerLaborCost2026({
    monthlyResults: [month("2026-01", { referenceDate: "2026-02-01" })]
  }), /Periodo mensile non valido/);
  assert.throws(() => aggregateAnnualEmployerLaborCost2026({
    monthlyResults: [month("2026-01", { status: "draft" })]
  }), /non valido/);
});

test("rejects inconsistent gross-pay scopes across months", () => {
  assert.throws(() => aggregateAnnualEmployerLaborCost2026({
    monthlyResults: [
      month("2026-01"),
      month("2026-02", { grossPayrollScope: "Retribuzione comprensiva dei ratei" })
    ]
  }), /perimetro della retribuzione lorda deve essere identico/);
});

test("requires explicit, non-negative monthly totals and item detail", () => {
  assert.throws(() => aggregateAnnualEmployerLaborCost2026({
    monthlyResults: [month("2026-01", { employerInpsContributions: undefined })]
  }), /Contributi INPS netti azienda/);
  assert.throws(() => aggregateAnnualEmployerLaborCost2026({
    monthlyResults: [month("2026-01", { otherEmployerCosts: null })]
  }), /Dettaglio costi e crediti mensili mancante/);
});

test("rejects monthly totals whose component sums do not reconcile", () => {
  assert.throws(() => aggregateAnnualEmployerLaborCost2026({
    monthlyResults: [month("2026-01", { estimatedEmployerLaborCost: 1 })]
  }), /Totali mensili non coerenti/);
  assert.throws(() => aggregateAnnualEmployerLaborCost2026({
    monthlyResults: [month("2026-01", { employerInpsContributions: 250 })]
  }), /Totali mensili non coerenti/);
});

test("groups TFR accrual, TFR revaluation, INAIL and other employer costs separately", () => {
  const result = aggregateAnnualEmployerLaborCost2026({
    monthlyResults: [month("2026-01", {
      otherEmployerCosts: [
        { code: "TFR", type: "tfr_accrual", label: "Accantonamento TFR", amount: 100 },
        { code: "RIVALUTAZIONE", type: "tfr_revaluation", label: "Rivalutazione TFR", amount: 8 },
        { code: "INAIL", type: "inail", label: "Premio INAIL", amount: 25 }
      ],
      otherEmployerCostsTotal: 133,
      employerCostBeforeOtherCredits: 2240.15,
      estimatedEmployerLaborCost: 2230.15
    })]
  });
  assert.equal(result.otherEmployerCostsByType.find(x => x.type === "tfr_accrual").amount, 100);
  assert.equal(result.otherEmployerCostsByType.find(x => x.type === "tfr_revaluation").amount, 8);
  assert.equal(result.otherEmployerCostsByType.find(x => x.type === "inail").amount, 25);
});
