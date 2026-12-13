import test from "node:test";
import assert from "node:assert/strict";
import { aggregateMultipleEmployerCertificates2026 } from "../../src/payroll/multiple-employer-cu-aggregation-2026.js";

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

const period = (id, withholdingAgentId, start, end, values = {}) => ({
  id,
  withholdingAgentId,
  kind: "period",
  supersedes: [],
  employmentPeriods: [{ start, end }],
  amounts: amounts(values)
});

test("sums explicit values from two employers and deduplicates overlapping work days", () => {
  const result = aggregateMultipleEmployerCertificates2026({
    certificates: [
      period("cu-a", "employer-a", "2026-01-01", "2026-06-30", {
        employmentIncome: 12000,
        reportedGrossIrpef: 2760,
        withheldIrpef: 1000
      }),
      period("cu-b", "employer-b", "2026-06-01", "2026-12-31", {
        employmentIncome: 14000,
        reportedGrossIrpef: 3220,
        withheldIrpef: 1500
      })
    ]
  });
  assert.equal(result.amounts.employmentIncome, 26000);
  assert.equal(result.amounts.reportedGrossIrpef, 5980);
  assert.equal(result.amounts.withheldIrpef, 2500);
  assert.equal(result.distinctEmploymentDays, 365);
  assert.deepEqual(result.includedCertificateIds, ["cu-a", "cu-b"]);
});

test("a conguagliata annual CU replaces the explicitly listed period CUs of that employer", () => {
  const result = aggregateMultipleEmployerCertificates2026({
    certificates: [
      period("employer-a-h1", "employer-a", "2026-01-01", "2026-06-30", {
        employmentIncome: 10000,
        withheldIrpef: 1000
      }),
      period("employer-a-h2", "employer-a", "2026-07-01", "2026-12-31", {
        employmentIncome: 12000,
        withheldIrpef: 1200
      }),
      {
        id: "employer-a-final",
        withholdingAgentId: "employer-a",
        kind: "annual-final",
        supersedes: ["employer-a-h1", "employer-a-h2"],
        employmentPeriods: [{ start: "2026-01-01", end: "2026-12-31" }],
        amounts: amounts({ employmentIncome: 22000, withheldIrpef: 2200 })
      },
      period("employer-b", "employer-b", "2026-04-01", "2026-12-31", {
        employmentIncome: 9000,
        withheldIrpef: 700
      })
    ]
  });
  assert.equal(result.amounts.employmentIncome, 31000);
  assert.equal(result.amounts.withheldIrpef, 2900);
  assert.deepEqual(result.includedCertificateIds, ["employer-a-final", "employer-b"]);
  assert.deepEqual(result.excludedSupersededCertificateIds, ["employer-a-h1", "employer-a-h2"]);
  assert.equal(result.distinctEmploymentDays, 365);
});

test("a conguaglio that includes a previous employer CU excludes that CU from totals", () => {
  const result = aggregateMultipleEmployerCertificates2026({
    certificates: [
      period("previous-employer-cu", "employer-old", "2026-01-01", "2026-05-31", {
        employmentIncome: 8000,
        withheldIrpef: 600
      }),
      {
        id: "current-employer-final",
        withholdingAgentId: "employer-current",
        kind: "annual-final",
        supersedes: [],
        consolidates: ["previous-employer-cu"],
        employmentPeriods: [{ start: "2026-01-01", end: "2026-12-31" }],
        amounts: amounts({ employmentIncome: 26000, withheldIrpef: 2800 })
      }
    ]
  });
  assert.equal(result.amounts.employmentIncome, 26000);
  assert.equal(result.amounts.withheldIrpef, 2800);
  assert.deepEqual(result.excludedConsolidatedCertificateIds, ["previous-employer-cu"]);
  assert.deepEqual(result.includedCertificateIds, ["current-employer-final"]);
  assert.equal(result.distinctEmploymentDays, 365);
  assert.equal(result.totalIncomeForTaxCredits, null);
});

test("rejects cross-employer consolidation when the previous employer also has an active annual CU", () => {
  assert.throws(() => aggregateMultipleEmployerCertificates2026({
    certificates: [
      period("old-period", "employer-old", "2026-01-01", "2026-06-30"),
      {
        id: "old-final",
        withholdingAgentId: "employer-old",
        kind: "annual-final",
        supersedes: ["old-period"],
        employmentPeriods: [{ start: "2026-01-01", end: "2026-06-30" }],
        amounts: amounts()
      },
      {
        id: "new-final",
        withholdingAgentId: "employer-new",
        kind: "annual-final",
        supersedes: [],
        consolidates: ["old-period"],
        employmentPeriods: [{ start: "2026-01-01", end: "2026-12-31" }],
        amounts: amounts()
      }
    ]
  }), /già stata esclusa da un altro conguaglio/);
});

test("requires every money field, including explicit zero values", () => {
  const incomplete = period("cu-a", "employer-a", "2026-01-01", "2026-12-31");
  delete incomplete.amounts.withheldIrpef;
  assert.throws(() => aggregateMultipleEmployerCertificates2026({
    certificates: [incomplete]
  }), /withheldIrpef mancante/);
});

test("rejects duplicated certificate IDs", () => {
  const cu = period("same", "employer-a", "2026-01-01", "2026-12-31");
  assert.throws(() => aggregateMultipleEmployerCertificates2026({
    certificates: [cu, { ...cu }]
  }), /Identificativo CU duplicato/);
});

test("rejects a final certificate that tries to replace another employer's CU", () => {
  assert.throws(() => aggregateMultipleEmployerCertificates2026({
    certificates: [
      period("cu-a", "employer-a", "2026-01-01", "2026-06-30"),
      {
        id: "cu-b-final",
        withholdingAgentId: "employer-b",
        kind: "annual-final",
        supersedes: ["cu-a"],
        employmentPeriods: [{ start: "2026-01-01", end: "2026-12-31" }],
        amounts: amounts()
      }
    ]
  }), /stesso sostituto/);
});

test("rejects ambiguous multiple annual-final certificates for one employer", () => {
  const final = id => ({
    id,
    withholdingAgentId: "employer-a",
    kind: "annual-final",
    supersedes: ["period"],
    employmentPeriods: [{ start: "2026-01-01", end: "2026-12-31" }],
    amounts: amounts()
  });
  assert.throws(() => aggregateMultipleEmployerCertificates2026({
    certificates: [
      period("period", "employer-a", "2026-01-01", "2026-12-31"),
      final("final-1"),
      final("final-2")
    ]
  }), /già stata esclusa da un altro conguaglio/);
});

test("rejects malformed or out-of-year employment periods", () => {
  assert.throws(() => aggregateMultipleEmployerCertificates2026({
    certificates: [period("cu-a", "employer-a", "2025-12-31", "2026-01-01")]
  }), /data ISO 2026/);
  assert.throws(() => aggregateMultipleEmployerCertificates2026({
    certificates: [period("cu-b", "employer-b", "2026-12-31", "2026-01-01")]
  }), /invertito/);
});

test("blocks an unlisted period CU from the same issuer as an annual-final CU", () => {
  assert.throws(() => aggregateMultipleEmployerCertificates2026({
    certificates: [
      period("period-included", "employer-a", "2026-01-01", "2026-06-30"),
      period("period-not-listed", "employer-a", "2026-07-01", "2026-12-31"),
      {
        id: "annual-final",
        withholdingAgentId: "employer-a",
        kind: "annual-final",
        supersedes: ["period-included"],
        employmentPeriods: [{ start: "2026-01-01", end: "2026-12-31" }],
        amounts: amounts()
      }
    ]
  }), /CU periodica non inclusa/);
});

test("does not claim to calculate legal eligibility or tax", () => {
  const result = aggregateMultipleEmployerCertificates2026({
    certificates: [period("cu-a", "employer-a", "2026-01-01", "2026-12-31")]
  });
  assert.equal(result.legalEligibilityDetermined, false);
  assert.equal(result.taxCalculated, false);
  assert.equal(result.status, "aggregated-explicit-cu-values-review-required");
});


test("includes previous-employer treatment paid and subtracts recovery when a final CU consolidates that employer", () => {
  const result = aggregateMultipleEmployerCertificates2026({
    certificates: [
      period("previous-employer-cu", "employer-old", "2026-01-01", "2026-05-31", {
        employmentIncome: 5000,
        treatmentIntegrativoPaid: 200
      }),
      {
        id: "final-cu",
        withholdingAgentId: "employer-current",
        kind: "annual-final",
        supersedes: [],
        consolidates: ["previous-employer-cu"],
        employmentPeriods: [{ start: "2026-01-01", end: "2026-12-31" }],
        amounts: amounts({
          employmentIncome: 14000,
          treatmentIntegrativoPaid: 600,
          treatmentIntegrativoPreviousEmployersPaid: 200,
          treatmentIntegrativoPreviousEmployersRecovered: 50
        })
      }
    ]
  });
  assert.equal(result.amounts.treatmentIntegrativoPaid, 600);
  assert.equal(result.amounts.treatmentIntegrativoPreviousEmployersPaid, 200);
  assert.equal(result.amounts.treatmentIntegrativoPreviousEmployersRecovered, 50);
  assert.equal(result.amounts.treatmentIntegrativoEffectivePaid, 750);
});

test("rejects previous-employer treatment recovery greater than the amount paid", () => {
  assert.throws(() => aggregateMultipleEmployerCertificates2026({
    certificates: [period("cu-a", "employer-a", "2026-01-01", "2026-12-31", {
      treatmentIntegrativoPreviousEmployersPaid: 100,
      treatmentIntegrativoPreviousEmployersRecovered: 101
    })]
  }), /supera quello erogato/);
});
