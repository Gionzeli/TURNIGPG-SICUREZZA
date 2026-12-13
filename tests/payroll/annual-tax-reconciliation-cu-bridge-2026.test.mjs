import test from "node:test";
import assert from "node:assert/strict";
import { aggregateMultipleEmployerCertificates2026 } from "../../src/payroll/multiple-employer-cu-aggregation-2026.js";
import { reconcileAnnualPayrollSettlementFromMultipleCU2026 } from "../../src/payroll/annual-tax-reconciliation-cu-bridge-2026.js";
import { calculateEmployeeTaxReliefs2026 } from "../../src/payroll/italian-employee-tax-reliefs-2026.js";

const amounts = (overrides = {}) => ({
  employmentIncome: 14000,
  otherTaxableIncome: 0,
  reportedGrossIrpef: 3220,
  withheldIrpef: 900,
  withheldRegionalAddizionale: 120,
  withheldMunicipalAddizionaleTaxYearAdvance: 20,
  withheldMunicipalAddizionaleTaxYearBalance: 30,
  withheldMunicipalAddizionaleFollowingYearAdvance: 45,
  withheldEmployeeSocialContribution: 1200,
  withheldSubstituteTaxes: 100,
  treatmentIntegrativoPaid: 700,
  treatmentIntegrativoPreviousEmployersPaid: 0,
  treatmentIntegrativoPreviousEmployersRecovered: 0,
  ...overrides
});

const aggregate = () => aggregateMultipleEmployerCertificates2026({
  certificates: [{
    id: "cu-final",
    withholdingAgentId: "employer-a",
    kind: "period",
    supersedes: [],
    employmentPeriods: [{ start: "2026-01-01", end: "2026-12-31" }],
    amounts: amounts()
  }]
});

const tiResult = (overrides = {}) => ({
  taxYear: 2026,
  annualEntitlement: 1200,
  alreadyPaid: 700,
  employmentIncome: 14000,
  employmentDays: 365,
  ...overrides
});

const employeeTaxReliefs = () => calculateEmployeeTaxReliefs2026({
  totalIncome: 14000,
  employmentIncome: 14000,
  employmentDays: 365,
  employeeCategoryEligible: true
});

const expectedAnnualAmounts = {
  grossIrpefBeforeDeductions: 3220,
  otherAdmittedTaxCredits: 0,
  expectedRegionalAddizionale: 150,
  expectedMunicipalAddizionale: 60,
  expectedEmployeeSocialContribution: 1300,
  expectedSubstituteTaxes: 100
};

test("uses deduplicated CU withholding totals and TI paid from the same aggregation", () => {
  const result = reconcileAnnualPayrollSettlementFromMultipleCU2026({
    aggregatedCertificates: aggregate(),
    trattamentoIntegrativoResult: tiResult(),
    employeeTaxReliefs: employeeTaxReliefs(),
    expectedAnnualAmounts
  });
  assert.equal(result.reconciliation.irpef.withheld, 900);
  assert.equal(result.reconciliation.regionalAddizionale.withheld, 120);
  assert.equal(result.reconciliation.municipalAddizionale.withheld, 50);
  assert.equal(result.municipalAddizionaleWithheldForTaxYear, 50);
  assert.equal(result.municipalAddizionaleAdvanceForFollowingYearExcluded, 45);
  assert.equal(result.reconciliation.employeeSocialContribution.withheld, 1200);
  assert.equal(result.reconciliation.substituteTaxes.withheld, 100);
  assert.equal(result.reconciliation.trattamentoIntegrativo.alreadyPaid, 700);
  assert.equal(result.reconciliation.trattamentoIntegrativo.creditToWorker, 500);
  assert.equal(result.certificateReportedGrossIrpefReference, 3220);
});

test("rejects a TI result calculated with paid amounts different from aggregated CU", () => {
  assert.throws(() => reconcileAnnualPayrollSettlementFromMultipleCU2026({
    aggregatedCertificates: aggregate(),
    trattamentoIntegrativoResult: tiResult({ alreadyPaid: 650 }),
    employeeTaxReliefs: employeeTaxReliefs(),
    expectedAnnualAmounts
  }), /non coincide con le CU/);
});

test("rejects a TI result calculated with different unique employment days", () => {
  assert.throws(() => reconcileAnnualPayrollSettlementFromMultipleCU2026({
    aggregatedCertificates: aggregate(),
    trattamentoIntegrativoResult: tiResult({ employmentDays: 300 }),
    employeeTaxReliefs: employeeTaxReliefs(),
    expectedAnnualAmounts
  }), /Giorni di lavoro/);
});

test("does not accept an unverified CU aggregation or missing annual tax amounts", () => {
  assert.throws(() => reconcileAnnualPayrollSettlementFromMultipleCU2026({
    aggregatedCertificates: { status: "review-required" },
    trattamentoIntegrativoResult: tiResult(),
    employeeTaxReliefs: employeeTaxReliefs(),
    expectedAnnualAmounts
  }), /Aggregazione CU/);
  const incomplete = { ...expectedAnnualAmounts };
  delete incomplete.expectedRegionalAddizionale;
  assert.throws(() => reconcileAnnualPayrollSettlementFromMultipleCU2026({
    aggregatedCertificates: aggregate(),
    trattamentoIntegrativoResult: tiResult(),
    employeeTaxReliefs: employeeTaxReliefs(),
    expectedAnnualAmounts: incomplete
  }), /Addizionale regionale attesa/);
});



test("requires reviewed employee tax reliefs before annual CU reconciliation", () => {
  assert.throws(() => reconcileAnnualPayrollSettlementFromMultipleCU2026({
    aggregatedCertificates: aggregate(),
    trattamentoIntegrativoResult: tiResult(),
    expectedAnnualAmounts
  }), /Detrazioni lavoro 2026 non valide/);
});

test("reconciles treatment paid by previous employers from a conguaglio CU without adding the excluded CU twice", () => {
  const aggregatedCertificates = aggregateMultipleEmployerCertificates2026({
    certificates: [
      {
        id: "old-cu",
        withholdingAgentId: "old-employer",
        kind: "period",
        supersedes: [],
        employmentPeriods: [{ start: "2026-01-01", end: "2026-05-31" }],
        amounts: amounts({ employmentIncome: 5000, treatmentIntegrativoPaid: 200 })
      },
      {
        id: "current-final-cu",
        withholdingAgentId: "current-employer",
        kind: "annual-final",
        supersedes: [],
        consolidates: ["old-cu"],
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
  const result = reconcileAnnualPayrollSettlementFromMultipleCU2026({
    aggregatedCertificates,
    trattamentoIntegrativoResult: tiResult({ alreadyPaid: 750 }),
    employeeTaxReliefs: employeeTaxReliefs(),
    expectedAnnualAmounts
  });
  assert.deepEqual(result.includedCertificateIds, ["current-final-cu"]);
  assert.deepEqual(result.excludedConsolidatedCertificateIds, ["old-cu"]);
  assert.equal(result.certificateTreatmentIntegrativoPoint391Total, 600);
  assert.equal(result.reconciliation.trattamentoIntegrativo.alreadyPaid, 750);
});


test("excludes the municipal advance for the following tax year from the current annual settlement", () => {
  const result = reconcileAnnualPayrollSettlementFromMultipleCU2026({
    aggregatedCertificates: aggregate(),
    trattamentoIntegrativoResult: tiResult(),
    employeeTaxReliefs: employeeTaxReliefs(),
    expectedAnnualAmounts
  });
  assert.equal(result.reconciliation.municipalAddizionale.withheld, 50);
  assert.notEqual(result.reconciliation.municipalAddizionale.withheld, 95);
  assert.equal(result.municipalAddizionaleAdvanceForFollowingYearExcluded, 45);
});
