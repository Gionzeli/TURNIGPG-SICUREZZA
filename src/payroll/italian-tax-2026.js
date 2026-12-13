const EURO = value => Math.round((value + Number.EPSILON) * 100) / 100;

function positiveAmount(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new TypeError(label + " non valido");
  return number;
}

/** Generic marginal-bracket calculator. Each bracket has upperBound and rate. */
export function calculateProgressiveTax(taxableIncome, brackets) {
  const income = positiveAmount(taxableIncome, "Imponibile");
  if (!Array.isArray(brackets) || brackets.length === 0) throw new TypeError("Scaglioni obbligatori");
  let lower = 0;
  let tax = 0;
  for (const bracket of brackets) {
    const upper = bracket.upperBound === null ? Infinity : Number(bracket.upperBound);
    const rate = Number(bracket.rate);
    if (!(upper > lower) || !Number.isFinite(rate) || rate < 0 || rate > 1) {
      throw new TypeError("Scaglione fiscale non valido");
    }
    tax += Math.max(0, Math.min(income, upper) - lower) * rate;
    lower = upper;
    if (income <= upper) break;
  }
  if (income > lower && Number.isFinite(lower)) throw new TypeError("Scaglioni incompleti: manca lo scaglione finale");
  return EURO(tax);
}

export const IRPEF_BRACKETS_2026 = Object.freeze([
  Object.freeze({ upperBound: 28000, rate: 0.23 }),
  Object.freeze({ upperBound: 50000, rate: 0.33 }),
  Object.freeze({ upperBound: null, rate: 0.43 })
]);

export const PUGLIA_REGIONAL_TAX_2026 = Object.freeze([
  Object.freeze({ upperBound: 15000, rate: 0.0133 }),
  Object.freeze({ upperBound: 28000, rate: 0.0213 }),
  Object.freeze({ upperBound: 50000, rate: 0.0323 }),
  Object.freeze({ upperBound: null, rate: 0.0333 })
]);

/**
 * Calculate the employee-side social contribution only when the exact
 * employee rate and annual ceiling are supplied from a verified payslip/
 * INPS classification. No generic percentage is assumed for HV17.
 */
export function calculateEmployeeSocialContribution({ taxableContributionBase, employeeRatePercent, annualContributionCeiling = null, alreadyContributedBase = 0 }) {
  const base = positiveAmount(taxableContributionBase, "Imponibile contributivo");
  const rate = positiveAmount(employeeRatePercent, "Aliquota lavoratore");
  const previous = positiveAmount(alreadyContributedBase, "Imponibile contributivo già utilizzato");
  if (rate > 100) throw new TypeError("Aliquota lavoratore non valida");
  const ceiling = annualContributionCeiling === null ? Infinity : positiveAmount(annualContributionCeiling, "Massimale contributivo");
  const remaining = Math.max(0, ceiling - previous);
  const chargeableBase = Math.min(base, remaining);
  return {
    chargeableBase: EURO(chargeableBase),
    employeeRatePercent: rate,
    employeeContribution: EURO(chargeableBase * rate / 100),
    annualCeilingApplied: Number.isFinite(ceiling),
    requiresClassificationCheck: true
  };
}

/**
 * 2026 substitute-tax candidates. Amounts must be extracted/validated from
 * distinct payroll items; this helper does not identify eligible lines itself.
 */
export function calculate2026SubstituteTax({
  priorYearEmploymentIncome,
  qualifyingRenewalIncrease = 0,
  qualifyingShiftAndPremiums = 0,
  writtenWaiverOfShiftRelief = false
}) {
  const priorIncome = positiveAmount(priorYearEmploymentIncome, "Reddito lavoro dipendente anno precedente");
  const renewalAmount = positiveAmount(qualifyingRenewalIncrease, "Incrementi da rinnovo");
  const shiftAmount = positiveAmount(qualifyingShiftAndPremiums, "Maggiorazioni e indennità di turno");
  const renewalEligible = priorIncome <= 33000;
  const shiftEligible = priorIncome <= 40000 && !writtenWaiverOfShiftRelief;
  const renewalTaxable = renewalEligible ? renewalAmount : 0;
  const shiftTaxable = shiftEligible ? Math.min(shiftAmount, 1500) : 0;
  const shiftOrdinaryTaxable = shiftAmount - shiftTaxable;
  return {
    renewal: {
      eligible: renewalEligible,
      taxableAmount: EURO(renewalTaxable),
      substituteRatePercent: renewalEligible ? 5 : null,
      substituteTax: EURO(renewalTaxable * 0.05)
    },
    shiftAndPremiums: {
      eligible: shiftEligible,
      taxableAmount: EURO(shiftTaxable),
      ordinaryTaxableExcess: EURO(shiftOrdinaryTaxable),
      annualLimit: 1500,
      substituteRatePercent: shiftEligible ? 15 : null,
      substituteTax: EURO(shiftTaxable * 0.15)
    },
    note: "Verificare che ogni voce sia effettivamente agevolabile, non duplicata e riferita al periodo d'imposta 2026. Le due agevolazioni hanno presupposti e limiti distinti."
  };
}

/**
 * Annual gross IRPEF and regional add-on. Employment deductions, family
 * credits, tax-credit caps, municipal tax and special-tax items are returned
 * separately/not inferred; the result is not a net-pay estimate.
 */
export function calculateAnnualTax2026({ taxableIncome, regionalBrackets = null, regionalTaxableIncome = null }) {
  const income = positiveAmount(taxableIncome, "Reddito imponibile IRPEF");
  const irpefGross = calculateProgressiveTax(income, IRPEF_BRACKETS_2026);
  const regional = regionalBrackets
    ? calculateProgressiveTax(regionalTaxableIncome ?? income, regionalBrackets)
    : null;
  return {
    taxYear: 2026,
    taxableIncome: EURO(income),
    irpefGrossBeforeDeductions: irpefGross,
    regionalAddizionale: regional,
    municipalAddizionale: null,
    employmentAndFamilyTaxCredits: null,
    netIrpef: null,
    requiresMunicipalityConfiguration: true,
    requiresTaxCreditCalculation: true
  };
}


/**
 * Municipal addizionale requires a municipality/year-specific rate and
 * exemption rule. The exemption mode must be explicit because some thresholds
 * are cliff exemptions (tax on the full base after threshold) and others are
 * structured differently.
 */
export function calculateMunicipalAddizionale({
  taxableIncome,
  ratePercent,
  exemptionThreshold = 0,
  exemptionMode = "none"
}) {
  const income = positiveAmount(taxableIncome, "Imponibile comunale");
  const rate = positiveAmount(ratePercent, "Aliquota comunale");
  const threshold = positiveAmount(exemptionThreshold, "Soglia di esenzione");
  if (rate > 100) throw new TypeError("Aliquota comunale non valida");
  if (!["none", "full-base-if-exceeded", "excess-only"].includes(exemptionMode)) {
    throw new TypeError("Modalità di esenzione comunale non valida");
  }
  const exempt = exemptionMode !== "none" && income <= threshold;
  const taxableBase = exempt
    ? 0
    : exemptionMode === "excess-only"
      ? Math.max(0, income - threshold)
      : income;
  return {
    taxableIncome: EURO(income),
    ratePercent: rate,
    exemptionThreshold: threshold,
    exemptionMode,
    exempt,
    taxableBase: EURO(taxableBase),
    municipalAddizionale: EURO(taxableBase * rate / 100),
    requiresMunicipalityYearVerification: true
  };
}
