import test from "node:test";
import assert from "node:assert/strict";
import { calculateInpsContributionBreakdown2026 } from "../../src/payroll/inps-contribution-engine-2026.js";
import { INPS_2026_GENERAL_EMPLOYEE_REFERENCES } from "../../src/payroll/inps-2026-reference-values.js";

const base = {
  referenceDate: "2026-12-01",
  employerClassification: {
    csc: "12345",
    ca: "nessuno",
    positionReference: "posizione aziendale verificata in INPS",
    rulesVerified: true
  },
  workerProfile: {
    insuranceProfile: "dipendente settore privato - profilo da posizione INPS",
    contributionSeniorityProfile: "iscritto dopo il 31/12/1995; requisito documentato",
    rulesVerified: true
  },
  payrollPeriod: {
    id: "2026-12",
    startDate: "2026-12-01",
    endDate: "2026-12-31"
  },
  components: [{
    code: "IVS",
    label: "Quota IVS",
    employeeBase: 1500,
    employeeRatePercent: 9.19,
    employerBase: 1500,
    employerRatePercent: 23.81,
    validFrom: "2026-01-01",
    source: "Aliquote verificate sulla posizione INPS/UNIEMENS aziendale",
    rulesVerified: true
  }]
};

test("keeps the official 2026 general reference values separate from the GPG rate table", () => {
  assert.equal(INPS_2026_GENERAL_EMPLOYEE_REFERENCES.dailyMinimumWage, 58.13);
  assert.equal(INPS_2026_GENERAL_EMPLOYEE_REFERENCES.weeklyMinimumWage, 244.74);
  assert.equal(INPS_2026_GENERAL_EMPLOYEE_REFERENCES.annualFirstPensionableBand, 56224);
  assert.equal(INPS_2026_GENERAL_EMPLOYEE_REFERENCES.annualContributionCeilingForPost1995FirstInsured, 122295);
  assert.equal(INPS_2026_GENERAL_EMPLOYEE_REFERENCES.ivsGeneralRateReferencePercent, 33);
});

test("calculates employee and employer shares from explicit, independently supplied rates", () => {
  const result = calculateInpsContributionBreakdown2026(base);
  assert.equal(result.employeeContributionWithheld, 137.85);
  assert.equal(result.employerContributionsGross, 357.15);
  assert.equal(result.employerContributionsNet, 357.15);
  assert.equal(result.finalEmployerCost, null);
  assert.equal(result.status, "calculated-from-explicit-verified-rates-and-bases");
});

test("does not assume a contribution rate when one is omitted", () => {
  const incomplete = structuredClone(base);
  delete incomplete.components[0].employeeRatePercent;
  assert.throws(() => calculateInpsContributionBreakdown2026(incomplete), /Aliquota lavoratore IVS/);
});

test("requires explicit verified employer classification and worker profile", () => {
  const badCsc = structuredClone(base);
  badCsc.employerClassification.rulesVerified = false;
  assert.throws(() => calculateInpsContributionBreakdown2026(badCsc), /Inquadramento INPS aziendale non verificato/);
  const badWorker = structuredClone(base);
  badWorker.workerProfile.rulesVerified = false;
  assert.throws(() => calculateInpsContributionBreakdown2026(badWorker), /Profilo previdenziale del lavoratore non verificato/);
});

test("requires an official source and verified effective-date rule for every component", () => {
  const missingSource = structuredClone(base);
  delete missingSource.components[0].source;
  assert.throws(() => calculateInpsContributionBreakdown2026(missingSource), /Fonte della voce IVS/);
  const notEffective = structuredClone(base);
  notEffective.components[0].validFrom = "2027-01-01";
  assert.throws(() => calculateInpsContributionBreakdown2026(notEffective), /non è valida/);
});

test("applies an annual ceiling only from the verified cumulative base provided by the caller", () => {
  const capped = structuredClone(base);
  capped.components[0].employeeBase = 1000;
  capped.components[0].employerBase = 1000;
  capped.components[0].employeeAnnualCap = {
    annualLimit: 122295,
    yearToDateBeforePeriod: 122000,
    currentPeriodBase: 1000
  };
  capped.components[0].employerAnnualCap = {
    annualLimit: 122295,
    yearToDateBeforePeriod: 122000,
    currentPeriodBase: 1000
  };
  const result = calculateInpsContributionBreakdown2026(capped);
  assert.equal(result.components[0].employeeBase, 295);
  assert.equal(result.components[0].employerBase, 295);
  assert.equal(result.employeeContributionWithheld, 27.11);
  assert.equal(result.employerContributionsGross, 70.24);
});

test("rejects a cap when the cumulative-base inputs do not match the current payroll base", () => {
  const invalid = structuredClone(base);
  invalid.components[0].employeeAnnualCap = {
    annualLimit: 122295,
    yearToDateBeforePeriod: 122000,
    currentPeriodBase: 900
  };
  assert.throws(() => calculateInpsContributionBreakdown2026(invalid), /base del periodo diversa/);
});

test("keeps employer credits separate from employee deductions", () => {
  const result = calculateInpsContributionBreakdown2026({
    ...base,
    employerCredits: [{
      code: "ESONERO",
      label: "Esonero contributivo aziendale",
      amount: 50,
      source: "Provvedimento agevolativo individuale verificato",
      rulesVerified: true
    }]
  });
  assert.equal(result.employeeContributionWithheld, 137.85);
  assert.equal(result.employerContributionsGross, 357.15);
  assert.equal(result.employerCreditsTotal, 50);
  assert.equal(result.employerContributionsNet, 307.15);
});

test("rejects unverified credits, duplicate components and invalid rates", () => {
  assert.throws(() => calculateInpsContributionBreakdown2026({
    ...base,
    employerCredits: [{ code: "X", label: "X", amount: 10, source: "Fonte", rulesVerified: false }]
  }), /Agevolazione aziendale non verificata/);
  const duplicate = structuredClone(base);
  duplicate.components.push({ ...duplicate.components[0] });
  assert.throws(() => calculateInpsContributionBreakdown2026(duplicate), /Voce contributiva duplicata/);
  const badRate = structuredClone(base);
  badRate.components[0].employeeRatePercent = 101;
  assert.throws(() => calculateInpsContributionBreakdown2026(badRate), /percentuale esplicita/);
});

test("requires explicit zero values and a valid 2026 reference date", () => {
  const zero = structuredClone(base);
  zero.components[0].employeeRatePercent = 0;
  zero.components[0].employerRatePercent = 0;
  const result = calculateInpsContributionBreakdown2026(zero);
  assert.equal(result.employeeContributionWithheld, 0);
  assert.equal(result.employerContributionsGross, 0);
  assert.throws(() => calculateInpsContributionBreakdown2026({
    ...base,
    referenceDate: "2025-12-31"
  }), /accetta date dal 2026/);
});
