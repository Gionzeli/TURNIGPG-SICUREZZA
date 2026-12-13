import test from "node:test";
import assert from "node:assert/strict";
import { aggregateMultipleEmployerCertificates2026 } from "../../src/payroll/multiple-employer-cu-aggregation-2026.js";
import { calculateTrattamentoIntegrativoFromMultipleCU2026 } from "../../src/payroll/cu-treatment-integrativo-bridge-2026.js";

const amounts = (overrides = {}) => ({
  employmentIncome: 0,
  otherTaxableIncome: 0,
  reportedGrossIrpef: 0,
  withheldIrpef: 0,
  withheldRegionalAddizionale: 0,
  withheldMunicipalAddizionaleTaxYearAdvance: 0,
  withheldMunicipalAddizionaleTaxYearBalance: 0,
  withheldMunicipalAddizionaleFollowingYearAdvance: 0,
  withheldEmployeeSocialContribution: 0,
  withheldSubstituteTaxes: 0,
  treatmentIntegrativoPaid: 0,
  treatmentIntegrativoPreviousEmployersPaid: 0,
  treatmentIntegrativoPreviousEmployersRecovered: 0,
  ...overrides
});

const period = (id, employer, start, end, values = {}) => ({
  id,
  withholdingAgentId: employer,
  kind: "period",
  supersedes: [],
  employmentPeriods: [{ start, end }],
  amounts: amounts(values)
});

const calculate = aggregatedCertificates => calculateTrattamentoIntegrativoFromMultipleCU2026({
  aggregatedCertificates,
  incomeBaseForTreatmentIntegrativo: 14000,
  incomeBaseReviewed: true,
  employmentCategoryEligible: true,
  employmentGrossTax: 3220,
  employmentDeduction: 1955
});

test("bridges multiple non-conguagliate CUs using summed paid treatment and unique days", () => {
  const aggregated = aggregateMultipleEmployerCertificates2026({
    certificates: [
      period("cu-a", "employer-a", "2026-01-01", "2026-06-30", {
        employmentIncome: 8000,
        treatmentIntegrativoPaid: 300
      }),
      period("cu-b", "employer-b", "2026-06-01", "2026-12-31", {
        employmentIncome: 6000,
        treatmentIntegrativoPaid: 400
      })
    ]
  });
  const result = calculate(aggregated);
  assert.equal(aggregated.amounts.employmentIncome, 14000);
  assert.equal(aggregated.distinctEmploymentDays, 365);
  assert.equal(result.alreadyPaid, 700);
  assert.equal(result.annualEntitlement, 1200);
  assert.equal(result.balanceToPay, 500);
});

test("uses only the annual conguaglio CU when it consolidates a previous employer CU", () => {
  const aggregated = aggregateMultipleEmployerCertificates2026({
    certificates: [
      period("previous-cu", "employer-old", "2026-01-01", "2026-05-31", {
        employmentIncome: 5000,
        treatmentIntegrativoPaid: 200
      }),
      {
        id: "final-cu",
        withholdingAgentId: "employer-current",
        kind: "annual-final",
        supersedes: [],
        consolidates: ["previous-cu"],
        employmentPeriods: [{ start: "2026-01-01", end: "2026-12-31" }],
        amounts: amounts({
          employmentIncome: 14000,
          treatmentIntegrativoPaid: 600,
        treatmentIntegrativoPreviousEmployersPaid: 200,
        treatmentIntegrativoPreviousEmployersRecovered: 0
        })
      }
    ]
  });
  const result = calculate(aggregated);
  assert.equal(aggregated.amounts.employmentIncome, 14000);
  assert.equal(aggregated.amounts.treatmentIntegrativoEffectivePaid, 800);
  assert.equal(result.alreadyPaid, 800);
  assert.equal(result.balanceToPay, 400);
});

test("does not accept an invalid or incomplete CU aggregation result", () => {
  assert.throws(() => calculateTrattamentoIntegrativoFromMultipleCU2026({
    aggregatedCertificates: { status: "review-required" },
    incomeBaseForTreatmentIntegrativo: 14000,
    incomeBaseReviewed: true,
    employmentCategoryEligible: true,
    employmentGrossTax: 3220,
    employmentDeduction: 1955
  }), /aggregazione CU non valido/);
});

test("still requires a separately reviewed statutory income base", () => {
  const aggregated = aggregateMultipleEmployerCertificates2026({
    certificates: [period("cu-a", "employer-a", "2026-01-01", "2026-12-31", {
      employmentIncome: 14000
    })]
  });
  assert.throws(() => calculateTrattamentoIntegrativoFromMultipleCU2026({
    aggregatedCertificates: aggregated,
    incomeBaseForTreatmentIntegrativo: 14000,
    incomeBaseReviewed: false,
    employmentCategoryEligible: true,
    employmentGrossTax: 3220,
    employmentDeduction: 1955
  }), /Base reddituale.*non verificata/);
});
