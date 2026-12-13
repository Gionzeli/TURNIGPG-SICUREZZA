import test from "node:test";
import assert from "node:assert/strict";
import { calculateEmployeeTaxReliefs2026 } from "../../src/payroll/italian-employee-tax-reliefs-2026.js";
import {
  calculateAnnualTax2026,
  calculateEmployeeSocialContribution,
  calculateObservedEmployeeContributionRate,
  calculateEmployeeAdditionalContribution2026,
  calculateProgressiveTax,
  calculate2026SubstituteTax,
  PUGLIA_REGIONAL_TAX_2026,
  calculateMunicipalAddizionale,
  calculateRegionalAddizionale2026,
  calculateVerifiedMunicipalAddizionale2026,
  IRPEF_BRACKETS_2026
} from "../../src/payroll/italian-tax-2026.js";

test("2026 IRPEF uses 23%, 33%, 43% marginal brackets", () => {
  assert.equal(calculateProgressiveTax(28000, IRPEF_BRACKETS_2026), 6440);
  assert.equal(calculateProgressiveTax(50000, IRPEF_BRACKETS_2026), 13700);
  assert.equal(calculateProgressiveTax(60000, IRPEF_BRACKETS_2026), 18000);
});

test("Puglia 2026 regional addizionale uses the updated four brackets", () => {
  assert.equal(calculateProgressiveTax(15000, PUGLIA_REGIONAL_TAX_2026), 199.5);
  assert.equal(calculateProgressiveTax(30000, PUGLIA_REGIONAL_TAX_2026), 541);
  assert.equal(calculateProgressiveTax(60000, PUGLIA_REGIONAL_TAX_2026), 1520);
});

test("annual tax leaves municipality and tax credits unresolved unless configured", () => {
  const result = calculateAnnualTax2026({
    taxableIncome: 30000,
    regionalBrackets: PUGLIA_REGIONAL_TAX_2026
  });
  assert.equal(result.irpefGrossBeforeDeductions, 7100);
  assert.equal(result.regionalAddizionale, 541);
  assert.equal(result.municipalAddizionale, null);
  assert.equal(result.netIrpef, null);
});

test("employee INPS contribution requires explicit employee rate", () => {
  assert.throws(() => calculateEmployeeSocialContribution({ taxableContributionBase: 1000 }), /Aliquota lavoratore non valido/);
  const result = calculateEmployeeSocialContribution({
    taxableContributionBase: 2000,
    employeeRatePercent: 9.19,
    annualContributionCeiling: 10000,
    alreadyContributedBase: 9500
  });
  assert.equal(result.chargeableBase, 500);
  assert.equal(result.employeeContribution, 45.95);
  assert.equal(result.requiresClassificationCheck, true);
});


test("observed Securpol IVS rate is diagnostic evidence, not a universal legal default", () => {
  const result = calculateObservedEmployeeContributionRate({
    employeeContribution: 205.31,
    contributionBase: 2234
  });
  assert.equal(result.observedRatePercent, 9.19);
  assert.equal(result.evidenceType, "observed-payslip");
  assert.equal(result.legalRateInferred, false);
  assert.equal(result.reusableAsDefault, false);
  assert.equal(result.requiresClassificationCheck, true);
});

test("2026 additional employee IVS contribution applies only to eligible annual base above 56224", () => {
  const result = calculateEmployeeAdditionalContribution2026({
    annualContributionBase: 60000,
    alreadyContributedBase: 55000,
    eligible: true,
    annualContributionCeiling: 122295
  });
  assert.equal(result.chargeableBase, 3776);
  assert.equal(result.employeeContribution, 37.76);
  const belowThreshold = calculateEmployeeAdditionalContribution2026({
    annualContributionBase: 55000,
    alreadyContributedBase: 50000,
    eligible: true,
    annualContributionCeiling: 122295
  });
  assert.equal(belowThreshold.employeeContribution, 0);
  const notEligible = calculateEmployeeAdditionalContribution2026({
    annualContributionBase: 60000,
    alreadyContributedBase: 55000,
    eligible: false,
    annualContributionCeiling: 122295
  });
  assert.equal(notEligible.employeeContribution, 0);
  assert.throws(() => calculateEmployeeAdditionalContribution2026({
    annualContributionBase: 60000,
    alreadyContributedBase: 55000
  }), /applicabilità/);
});

test("2026 shift premium substitute tax is 15% up to 1500 and requires 2025 income threshold", () => {
  const result = calculate2026SubstituteTax({
    priorYearEmploymentIncome: 40000,
    employmentSector: "private",
    specialTourismSupplementReceived: false,
    qualifyingShiftAndPremiums: 1800
  });
  assert.equal(result.shiftAndPremiums.taxableAmount, 1500);
  assert.equal(result.shiftAndPremiums.ordinaryTaxableExcess, 300);
  assert.equal(result.shiftAndPremiums.substituteTax, 225);
  assert.equal(result.renewal.eligible, false);
  assert.equal(result.shiftAndPremiums.substituteRatePercent, 15);
});

test("2026 substitute relief rejects threshold excess and honors written waiver", () => {
  const result = calculate2026SubstituteTax({
    priorYearEmploymentIncome: 40001,
    employmentSector: "private",
    qualifyingRenewalIncrease: 1000,
    renewalContractSignedDate: "2025-06-01",
    qualifyingRenewalIncreaseConfirmed: true,
    qualifyingShiftAndPremiums: 900,
    writtenWaiverOfShiftRelief: true,
    specialTourismSupplementReceived: false
  });
  assert.equal(result.renewal.eligible, false);
  assert.equal(result.shiftAndPremiums.eligible, false);
  assert.equal(result.shiftAndPremiums.ordinaryTaxableExcess, 900);
});

test("rejects incomplete or malformed tax brackets", () => {
  assert.throws(() => calculateProgressiveTax(1000, [{ upperBound: 500, rate: 0.1 }]), /Scaglioni incompleti/);
  assert.throws(() => calculateAnnualTax2026({ taxableIncome: -1 }), /non valido/);
});

test("2026 renewal increase relief applies at the 33000-euro prior-year threshold", () => {
  const result = calculate2026SubstituteTax({
    priorYearEmploymentIncome: 33000,
    employmentSector: "private",
    qualifyingRenewalIncrease: 1200,
    renewalContractSignedDate: "2025-06-01",
    qualifyingRenewalIncreaseConfirmed: true,
    specialTourismSupplementReceived: false
  });
  assert.equal(result.renewal.eligible, true);
  assert.equal(result.renewal.substituteRatePercent, 5);
  assert.equal(result.renewal.substituteTax, 60);
});

test("municipal addizionale supports explicit cliff exemption and excess-only modes", () => {
  const exempt = calculateMunicipalAddizionale({
    taxableIncome: 10000,
    ratePercent: 0.75,
    exemptionThreshold: 10000,
    exemptionMode: "full-base-if-exceeded"
  });
  const cliff = calculateMunicipalAddizionale({
    taxableIncome: 10001,
    ratePercent: 0.75,
    exemptionThreshold: 10000,
    exemptionMode: "full-base-if-exceeded"
  });
  const excess = calculateMunicipalAddizionale({
    taxableIncome: 10001,
    ratePercent: 0.75,
    exemptionThreshold: 10000,
    exemptionMode: "excess-only"
  });
  assert.equal(exempt.municipalAddizionale, 0);
  assert.equal(cliff.municipalAddizionale, 75.01);
  assert.equal(excess.municipalAddizionale, 0.01);
});

test("municipal addizionale supports explicit progressive brackets with a cliff exemption", () => {
  const result = calculateMunicipalAddizionale({
    taxableIncome: 30000,
    brackets: [
      { upperBound: 15000, rate: 0.005 },
      { upperBound: 28000, rate: 0.006 },
      { upperBound: null, rate: 0.008 }
    ],
    exemptionThreshold: 10000,
    exemptionMode: "full-base-if-exceeded"
  });
  assert.equal(result.taxableBase, 30000);
  assert.equal(result.municipalAddizionale, 169);
  assert.equal(result.ratePercent, null);
  assert.equal(result.requiresMunicipalityYearVerification, true);
});

test("municipal addizionale requires explicit valid exemption mode", () => {
  assert.throws(() => calculateMunicipalAddizionale({
    taxableIncome: 20000,
    ratePercent: 0.75,
    exemptionMode: "guess"
  }), /Modalità di esenzione/);
});

test("2026 substitute taxes require explicit sector and qualifying renewal conditions", () => {
  assert.throws(() => calculate2026SubstituteTax({
    priorYearEmploymentIncome: 30000,
    qualifyingShiftAndPremiums: 500
  }), /Settore del datore/);
  const publicEmployee = calculate2026SubstituteTax({
    priorYearEmploymentIncome: 30000,
    employmentSector: "public",
    qualifyingRenewalIncrease: 500,
    renewalContractSignedDate: "2025-06-01",
    qualifyingRenewalIncreaseConfirmed: true,
    qualifyingShiftAndPremiums: 500,
    specialTourismSupplementReceived: false
  });
  assert.equal(publicEmployee.renewal.eligible, false);
  assert.equal(publicEmployee.shiftAndPremiums.eligible, false);
});

test("2026 renewal relief rejects a missing or out-of-period CCNL renewal date", () => {
  const result = calculate2026SubstituteTax({
    priorYearEmploymentIncome: 30000,
    employmentSector: "private",
    qualifyingRenewalIncrease: 500,
    renewalContractSignedDate: "2023-12-31",
    qualifyingRenewalIncreaseConfirmed: true,
    specialTourismSupplementReceived: false
  });
  assert.equal(result.renewal.eligible, false);
});

test("2026 shift premium relief excludes written waiver and special tourism supplement recipients", () => {
  const result = calculate2026SubstituteTax({
    priorYearEmploymentIncome: 30000,
    employmentSector: "private",
    qualifyingShiftAndPremiums: 500,
    writtenWaiverOfShiftRelief: false,
    specialTourismSupplementReceived: true
  });
  assert.equal(result.shiftAndPremiums.eligible, false);
  assert.equal(result.shiftAndPremiums.taxableAmount, 0);
});


test("2026 shift premium relief applies the 1500 euro cap cumulatively across the year", () => {
  const result = calculate2026SubstituteTax({
    priorYearEmploymentIncome: 30000,
    employmentSector: "private",
    qualifyingShiftAndPremiums: 500,
    shiftAndPremiumsAlreadyTaxedYtd: 1200,
    specialTourismSupplementReceived: false
  });
  assert.equal(result.shiftAndPremiums.annualLimitRemainingBeforePeriod, 300);
  assert.equal(result.shiftAndPremiums.taxableAmount, 300);
  assert.equal(result.shiftAndPremiums.ordinaryTaxableExcess, 200);
  assert.equal(result.shiftAndPremiums.substituteTax, 45);
  assert.throws(() => calculate2026SubstituteTax({
    priorYearEmploymentIncome: 30000,
    employmentSector: "private",
    qualifyingShiftAndPremiums: 100,
    shiftAndPremiumsAlreadyTaxedYtd: 1501
  }), /superiore al limite annuo/);
});


test("calculates 2026 employee income tax deduction using TUIR art. 13 bands", async () => {
  const { calculateEmployeeIncomeTaxDeduction2026 } = await import("../../src/payroll/italian-tax-2026.js");
  const low = calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 14000,
    employmentIncome: 14000,
    employmentDays: 365
  });
  assert.equal(low.ordinaryDeduction, 1955);
  assert.equal(low.totalEmploymentDeduction, 1955);

  const middle = calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 22000,
    employmentIncome: 22000,
    employmentDays: 365
  });
  assert.equal(middle.ordinaryDeduction, 2459.19);

  const bonus65 = calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 30000,
    employmentIncome: 30000,
    employmentDays: 365
  });
  assert.equal(bonus65.ordinaryDeduction, 1736.19);
  assert.equal(bonus65.additional65, 65);
  assert.equal(bonus65.totalEmploymentDeduction, 1801.19);
});

test("prorates the 2026 employee deduction and respects fixed-term minimum", async () => {
  const { calculateEmployeeIncomeTaxDeduction2026 } = await import("../../src/payroll/italian-tax-2026.js");
  const fixed = calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 10000,
    employmentIncome: 10000,
    employmentDays: 180,
    fixedTermContract: true
  });
  assert.equal(fixed.ordinaryDeduction, 1380);
  assert.equal(fixed.statutoryMinimumApplied, true);
  assert.equal(fixed.workPeriodRatio, 0.4931);
  assert.throws(() => calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 10000,
    employmentIncome: 10000,
    employmentDays: 366
  }), /Giorni di lavoro/);
});


test("applies the 65 euro employment deduction increase only inside the statutory income interval", async () => {
  const { calculateEmployeeIncomeTaxDeduction2026 } = await import("../../src/payroll/italian-tax-2026.js");
  const at25000 = calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 25000,
    employmentIncome: 25000,
    employmentDays: 365
  });
  const at25001 = calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 25001,
    employmentIncome: 25001,
    employmentDays: 365
  });
  const at35000 = calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 35000,
    employmentIncome: 35000,
    employmentDays: 365
  });
  const at35001 = calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 35001,
    employmentIncome: 35001,
    employmentDays: 365
  });
  assert.equal(at25000.additional65, 0);
  assert.equal(at25001.additional65, 65);
  assert.equal(at35000.additional65, 65);
  assert.equal(at35001.additional65, 0);
});

test("uses the first four decimal places for the employment period ratio", async () => {
  const { calculateEmployeeIncomeTaxDeduction2026 } = await import("../../src/payroll/italian-tax-2026.js");
  const result = calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 14000,
    employmentIncome: 14000,
    employmentDays: 1
  });
  assert.equal(result.workPeriodRatio, 0.0027);
  assert.equal(result.ordinaryDeductionBeforeMinimum, 5.28);
  assert.equal(result.ordinaryDeduction, 690);
});


test("truncates the income-band ratios to four decimal places as required by TUIR art. 13", async () => {
  const { calculateEmployeeIncomeTaxDeduction2026 } = await import("../../src/payroll/italian-tax-2026.js");
  const middleBand = calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 22000,
    employmentIncome: 22000,
    employmentDays: 365
  });
  const upperBand = calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 40000,
    employmentIncome: 40000,
    employmentDays: 365
  });
  assert.equal(middleBand.ordinaryDeduction, 2459.19);
  assert.equal(upperBand.ordinaryDeduction, 868.10);
});


test("applies the 690 euro permanent-contract minimum after prorating", async () => {
  const { calculateEmployeeIncomeTaxDeduction2026 } = await import("../../src/payroll/italian-tax-2026.js");
  const result = calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 3000,
    employmentIncome: 3000,
    employmentDays: 30
  });
  assert.equal(result.workPeriodRatio, 0.0821);
  assert.equal(result.ordinaryDeductionBeforeMinimum, 160.51);
  assert.equal(result.ordinaryDeduction, 690);
});

test("does not grant employee deductions without employment income", async () => {
  const { calculateEmployeeIncomeTaxDeduction2026 } = await import("../../src/payroll/italian-tax-2026.js");
  const result = calculateEmployeeIncomeTaxDeduction2026({
    totalIncomeForTaxCredits: 12000,
    employmentIncome: 0,
    employmentDays: 0
  });
  assert.equal(result.ordinaryDeduction, 0);
  assert.equal(result.additional65, 0);
  assert.equal(result.additionalEmploymentDeduction, 0);
});


test("calculates Puglia regional addizionale 2026 from the published regional decree", () => {
  const result = calculateRegionalAddizionale2026({
    taxableIncome: 30000,
    regionCode: "PUGLIA"
  });
  assert.equal(result.regionalAddizionale, 541);
  assert.equal(result.rulesVerified, true);
  assert.match(result.source, /DPGR n. 3/);
});

test("requires verified official brackets and source for other regions", () => {
  assert.throws(() => calculateRegionalAddizionale2026({
    taxableIncome: 30000,
    regionCode: "CAMPANIA"
  }), /scaglioni ufficiali 2026/);
  const result = calculateRegionalAddizionale2026({
    taxableIncome: 30000,
    regionCode: "CAMPANIA",
    regionalBrackets: [
      { upperBound: 15000, rate: 0.0123 },
      { upperBound: 28000, rate: 0.015 },
      { upperBound: null, rate: 0.02 }
    ],
    rulesVerified: true,
    rulesSource: "Delibera regionale ufficiale 2026, verificata"
  });
  assert.equal(result.regionalAddizionale, 419.5);
});

test("verified municipal calculation requires municipality-specific annual source", () => {
  assert.throws(() => calculateVerifiedMunicipalAddizionale2026({
    municipalityCode: "TEST01",
    municipalityName: "Comune di prova",
    taxableIncome: 30000,
    ratePercent: 0.6
  }), /delibera comunale ufficiale verificata/);
  const result = calculateVerifiedMunicipalAddizionale2026({
    municipalityCode: "TEST01",
    municipalityName: "Comune di prova",
    taxableIncome: 30000,
    ratePercent: 0.6,
    exemptionThreshold: 10000,
    exemptionMode: "full-base-if-exceeded",
    rulesVerified: true,
    rulesSource: "Delibera comunale 2026 pubblicata sul portale Dipartimento Finanze"
  });
  assert.equal(result.municipalAddizionale, 180);
  assert.equal(result.rulesVerified, true);
  assert.equal(result.requiresDomicileDateCheck, true);
});


test("keeps the two 2026 employee-deduction APIs in parity without double-counting the 65 euro increase", async () => {
  const { calculateEmployeeIncomeTaxDeduction2026 } = await import("../../src/payroll/italian-tax-2026.js");
  const cases = [
    { total: 14000, employment: 14000, days: 365, type: "permanent" },
    { total: 22000, employment: 22000, days: 365, type: "permanent" },
    { total: 30000, employment: 30000, days: 365, type: "permanent" },
    { total: 36000, employment: 36000, days: 365, type: "permanent" },
    { total: 10000, employment: 10000, days: 180, type: "fixed-term" },
    { total: 3000, employment: 3000, days: 30, type: "permanent" },
    { total: 12000, employment: 0, days: 0, type: "permanent" }
  ];
  for (const item of cases) {
    const taxApi = calculateEmployeeIncomeTaxDeduction2026({
      totalIncomeForTaxCredits: item.total,
      employmentIncome: item.employment,
      employmentDays: item.days,
      fixedTermContract: item.type === "fixed-term"
    });
    const reliefApi = calculateEmployeeTaxReliefs2026({
      totalIncome: item.total,
      employmentIncome: item.employment,
      employmentDays: item.days,
      employmentType: item.type,
      employeeCategoryEligible: true
    });
    assert.equal(
      reliefApi.employmentDeduction.proratedAmount,
      taxApi.totalEmploymentDeduction,
      `detrazione lavoro non coerente per reddito ${item.total}`
    );
    assert.equal(
      reliefApi.additionalEmploymentDeduction.proratedAmount,
      taxApi.additionalEmploymentDeduction,
      `ulteriore detrazione non coerente per reddito ${item.total}`
    );
  }
});
