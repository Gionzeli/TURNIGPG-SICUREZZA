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

// Puglia D.P.G.R. n. 3/2026 (28 May 2026): rates effective for tax year 2026.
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
 * Derive a diagnostic rate from an explicitly read payslip IVS amount and
 * contribution base. This is evidence from one payroll period, never a legal
 * default for the employer, CCNL, or worker.
 */
export function calculateObservedEmployeeContributionRate({
  employeeContribution,
  contributionBase
}) {
  const contribution = positiveAmount(employeeContribution, "Contributo IVS dipendente");
  const base = positiveAmount(contributionBase, "Imponibile contributivo");
  if (base === 0) throw new TypeError("Imponibile contributivo nullo");
  return {
    observedRatePercent: EURO(contribution / base * 100),
    employeeContribution: EURO(contribution),
    contributionBase: EURO(base),
    evidenceType: "observed-payslip",
    legalRateInferred: false,
    reusableAsDefault: false,
    requiresClassificationCheck: true
  };
}

/**
 * 2026 employee additional IVS contribution (1%) above the first pensionable
 * band. Eligibility and any applicable annual ceiling must come from the
 * worker's actual INPS insurance position; they are never inferred from CCNL.
 * The caller supplies the annual contribution base reached in this pay period
 * and the base already used before this period, so only the incremental
 * portion in the 2026 band is calculated.
 */
export function calculateEmployeeAdditionalContribution2026({
  annualContributionBase,
  alreadyContributedBase = 0,
  eligible,
  annualContributionCeiling = null
}) {
  const current = positiveAmount(annualContributionBase, "Imponibile contributivo annuo progressivo");
  const previous = positiveAmount(alreadyContributedBase, "Imponibile contributivo precedente");
  if (typeof eligible !== "boolean") {
    throw new TypeError("Verifica di applicabilità del contributo aggiuntivo obbligatoria");
  }
  const ceiling = annualContributionCeiling === null
    ? Infinity
    : positiveAmount(annualContributionCeiling, "Massimale contributivo annuo");
  if (Number.isFinite(ceiling) && ceiling < 56224) {
    throw new TypeError("Massimale contributivo inferiore alla prima fascia 2026");
  }
  const chargeableBase = eligible
    ? Math.max(0, Math.min(current, ceiling) - Math.max(previous, 56224))
    : 0;
  return {
    threshold2026: 56224,
    annualContributionCeiling: Number.isFinite(ceiling) ? EURO(ceiling) : null,
    eligible,
    chargeableBase: EURO(chargeableBase),
    employeeRatePercent: eligible ? 1 : 0,
    employeeContribution: EURO(chargeableBase * 0.01),
    requiresClassificationCheck: true
  };
}

/**
 * 2026 substitute-tax candidates. Legal eligibility is not inferred from an
 * amount or job title: private-sector status, qualifying CCNL renewal and
 * statutory exclusions must be explicitly confirmed by the caller.
 */
export function calculate2026SubstituteTax({
  priorYearEmploymentIncome,
  employmentSector,
  qualifyingRenewalIncrease = 0,
  renewalContractSignedDate = null,
  qualifyingRenewalIncreaseConfirmed = false,
  qualifyingShiftAndPremiums = 0,
  shiftAndPremiumsAlreadyTaxedYtd = 0,
  writtenWaiverOfShiftRelief = false,
  specialTourismSupplementReceived = false
}) {
  const priorIncome = positiveAmount(priorYearEmploymentIncome, "Reddito lavoro dipendente anno precedente");
  const renewalAmount = positiveAmount(qualifyingRenewalIncrease, "Incrementi da rinnovo");
  const shiftAmount = positiveAmount(qualifyingShiftAndPremiums, "Maggiorazioni e indennità di turno del periodo");
  const shiftAlreadyTaxed = positiveAmount(shiftAndPremiumsAlreadyTaxedYtd, "Maggiorazioni già agevolate nell'anno");
  if (shiftAlreadyTaxed > 1500) throw new TypeError("Importo già agevolato superiore al limite annuo di 1.500 euro");
  if (!["private", "public"].includes(employmentSector)) {
    throw new TypeError("Settore del datore di lavoro obbligatorio: private/public");
  }
  if (typeof qualifyingRenewalIncreaseConfirmed !== "boolean" ||
      typeof writtenWaiverOfShiftRelief !== "boolean" ||
      typeof specialTourismSupplementReceived !== "boolean") {
    throw new TypeError("Conferme di ammissibilità fiscale non valide");
  }

  let renewalDateEligible = false;
  if (renewalContractSignedDate !== null) {
    const date = String(renewalContractSignedDate);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + "T00:00:00Z"))) {
      throw new TypeError("Data sottoscrizione rinnovo CCNL non valida");
    }
    renewalDateEligible = date >= "2024-01-01" && date <= "2026-12-31";
  }
  const privateSector = employmentSector === "private";
  const renewalEligible = privateSector && priorIncome <= 33000 &&
    qualifyingRenewalIncreaseConfirmed && renewalDateEligible;
  const shiftEligible = privateSector && priorIncome <= 40000 &&
    !writtenWaiverOfShiftRelief && !specialTourismSupplementReceived;
  const renewalTaxable = renewalEligible ? renewalAmount : 0;
  const shiftLimitRemaining = Math.max(0, 1500 - shiftAlreadyTaxed);
  const shiftTaxable = shiftEligible ? Math.min(shiftAmount, shiftLimitRemaining) : 0;
  const shiftOrdinaryTaxable = shiftAmount - shiftTaxable;
  return {
    renewal: {
      eligible: renewalEligible,
      taxableAmount: EURO(renewalTaxable),
      substituteRatePercent: renewalEligible ? 5 : null,
      substituteTax: EURO(renewalTaxable * 0.05),
      reason: renewalEligible ? null : "Verificare settore privato, reddito 2025, rinnovo CCNL 2024-2026 e incremento effettivamente agevolabile."
    },
    shiftAndPremiums: {
      eligible: shiftEligible,
      taxableAmount: EURO(shiftTaxable),
      ordinaryTaxableExcess: EURO(shiftOrdinaryTaxable),
      annualLimit: 1500,
      alreadyTaxedYearToDate: EURO(shiftAlreadyTaxed),
      annualLimitRemainingBeforePeriod: EURO(shiftLimitRemaining),
      substituteRatePercent: shiftEligible ? 15 : null,
      substituteTax: EURO(shiftTaxable * 0.15),
      reason: shiftEligible ? null : "Verificare settore privato, reddito 2025, assenza di rinuncia scritta e cause di esclusione."
    },
    note: "Importi ammissibili da verificare voce per voce. La soglia di 1.500 euro è annuale e riguarda l'imponibile agevolabile; non identificare automaticamente tutte le maggiorazioni come agevolate."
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
  ratePercent = null,
  brackets = null,
  exemptionThreshold = 0,
  exemptionMode = "none"
}) {
  const income = positiveAmount(taxableIncome, "Imponibile comunale");
  const threshold = positiveAmount(exemptionThreshold, "Soglia di esenzione");
  if (!["none", "full-base-if-exceeded", "excess-only"].includes(exemptionMode)) {
    throw new TypeError("Modalità di esenzione comunale non valida");
  }
  const usesBrackets = Array.isArray(brackets) && brackets.length > 0;
  if (!usesBrackets && brackets !== null) {
    throw new TypeError("Scaglioni comunali non validi");
  }
  const rate = ratePercent === null ? null : positiveAmount(ratePercent, "Aliquota comunale");
  if (usesBrackets && rate !== null) {
    throw new TypeError("Specificare aliquota unica oppure scaglioni comunali, non entrambi");
  }
  if (!usesBrackets && rate === null) {
    throw new TypeError("Aliquota unica o scaglioni comunali obbligatori");
  }
  if (rate !== null && rate > 100) throw new TypeError("Aliquota comunale non valida");
  const exempt = exemptionMode !== "none" && income <= threshold;
  const taxableBase = exempt
    ? 0
    : exemptionMode === "excess-only"
      ? Math.max(0, income - threshold)
      : income;
  const tax = usesBrackets
    ? calculateProgressiveTax(taxableBase, brackets)
    : EURO(taxableBase * rate / 100);
  return {
    taxableIncome: EURO(income),
    ratePercent: rate,
    brackets: usesBrackets ? brackets : null,
    exemptionThreshold: threshold,
    exemptionMode,
    exempt,
    taxableBase: EURO(taxableBase),
    municipalAddizionale: tax,
    requiresMunicipalityYearVerification: true
  };
}


/**
 * TUIR art. 13, paragraphs 1, 1.1 and 6, tax year 2026.
 * The income base and the employment income/days must be reviewed inputs.
 * Statutory minimums (690/1380) are applied after prorating, and all ratios
 * are truncated to four decimal places as required by paragraph 6.
 * The separate 2025 Budget Law additional deduction is exposed separately.
 */
export function calculateEmployeeIncomeTaxDeduction2026({
  totalIncomeForTaxCredits,
  employmentIncome,
  employmentDays,
  fixedTermContract = false
}) {
  const income = positiveAmount(totalIncomeForTaxCredits, "Reddito complessivo rilevante per le detrazioni");
  const workIncome = positiveAmount(employmentIncome, "Reddito da lavoro dipendente");
  const days = Number(employmentDays);
  if (!Number.isInteger(days) || days < 0 || days > 365) {
    throw new TypeError("Giorni di lavoro non validi: usare un valore da 0 a 365");
  }
  if (typeof fixedTermContract !== "boolean") {
    throw new TypeError("Tipologia contratto non valida");
  }
  if (workIncome > 0 && days === 0) {
    throw new TypeError("I giorni di lavoro sono obbligatori se il reddito da lavoro è positivo");
  }

  const ratio = Math.floor((days / 365) * 10000) / 10000;
  let annualAmount = 0;
  let band = "over-50000";
  if (workIncome > 0 && income <= 15000) {
    band = "up-to-15000";
    annualAmount = 1955;
  } else if (workIncome > 0 && income <= 28000) {
    band = "15000-to-28000";
    annualAmount = 1910 + 1190 * (Math.floor(((28000 - income) / 13000) * 10000) / 10000);
  } else if (workIncome > 0 && income <= 50000) {
    band = "28000-to-50000";
    annualAmount = 1910 * (Math.floor(((50000 - income) / 22000) * 10000) / 10000);
  }

  const ordinaryBeforeMinimum = EURO(annualAmount * ratio);
  const statutoryMinimum = workIncome > 0 && days > 0 && income <= 15000
    ? (fixedTermContract ? 1380 : 690)
    : 0;
  const ordinaryDeduction = Math.max(ordinaryBeforeMinimum, statutoryMinimum);
  const additional65 = workIncome > 0 && income > 25000 && income <= 35000
    ? EURO(65 * ratio)
    : 0;

  let additionalAnnual = 0;
  if (workIncome > 0 && income > 20000 && income <= 32000) {
    additionalAnnual = 1000;
  } else if (workIncome > 0 && income > 32000 && income <= 40000) {
    additionalAnnual = 1000 * (Math.floor(((40000 - income) / 8000) * 10000) / 10000);
  }
  const additionalEmploymentDeduction = EURO(additionalAnnual * ratio);

  return {
    taxYear: 2026,
    legalReference: "TUIR art. 13, commi 1, 1.1 e 6; L. 207/2024, art. 1, commi 6-9",
    band,
    totalIncomeForTaxCredits: EURO(income),
    employmentIncome: EURO(workIncome),
    employmentDays: days,
    workPeriodRatio: ratio,
    fixedTermContract,
    ordinaryDeductionBeforeMinimum: ordinaryBeforeMinimum,
    statutoryMinimumApplied: statutoryMinimum > ordinaryBeforeMinimum,
    statutoryMinimumAmount: statutoryMinimum || null,
    ordinaryDeduction: EURO(ordinaryDeduction),
    additional65,
    totalEmploymentDeduction: EURO(ordinaryDeduction + additional65),
    additionalEmploymentDeduction,
    combinedEmploymentTaxDeductions: EURO(ordinaryDeduction + additional65 + additionalEmploymentDeduction),
    note: "Calcolo preliminare. Il reddito complessivo e il reddito da lavoro devono essere classificati e verificati separatamente. La detrazione minima di 690/1.380 euro si applica dopo la proporzione per il periodo di lavoro. L'ulteriore detrazione L. 207/2024 è esposta a parte; non confonderla con la detrazione art. 13. Verificare cumulo rapporti, incapienza e conguaglio."
  };
}


/**
 * Year-specific regional addizionale. Puglia 2026 is supplied from the
 * published DPGR 3/2026. Other regions must pass an explicitly reviewed
 * bracket table and its official source; no national/default rate is guessed.
 */
export function calculateRegionalAddizionale2026({
  taxableIncome,
  regionCode,
  regionalBrackets = null,
  rulesYear = 2026,
  rulesVerified = false,
  rulesSource = null
}) {
  if (Number(rulesYear) !== 2026) {
    throw new TypeError("Le regole regionali devono riferirsi all'anno d'imposta 2026");
  }
  const code = String(regionCode ?? "").trim().toUpperCase();
  if (!code) throw new TypeError("Regione di domicilio fiscale obbligatoria");
  let brackets;
  let source;
  if (code === "PUGLIA" || code === "16") {
    brackets = PUGLIA_REGIONAL_TAX_2026;
    source = "Regione Puglia, DPGR n. 3 del 28/05/2026, BURP n. 6 straord. del 29/05/2026";
  } else {
    if (!Array.isArray(regionalBrackets) || regionalBrackets.length === 0 ||
        rulesVerified !== true || typeof rulesSource !== "string" || !rulesSource.trim()) {
      throw new TypeError("Per questa Regione servono scaglioni ufficiali 2026, fonte e verifica esplicita");
    }
    brackets = regionalBrackets;
    source = rulesSource.trim();
  }
  const tax = calculateProgressiveTax(taxableIncome, brackets);
  return {
    taxYear: 2026,
    regionCode: code,
    taxableIncome: EURO(Number(taxableIncome)),
    regionalAddizionale: tax,
    brackets,
    source,
    rulesVerified: code === "PUGLIA" || code === "16" ? true : rulesVerified,
    requiresDomicileDateCheck: true
  };
}

/**
 * Strict municipal wrapper. The underlying arithmetic helper remains generic,
 * but this entry point refuses to calculate without the municipality's
 * year-specific published resolution/rules being explicitly verified.
 */
export function calculateVerifiedMunicipalAddizionale2026({
  municipalityCode,
  municipalityName,
  taxableIncome,
  ratePercent = null,
  brackets = null,
  exemptionThreshold = 0,
  exemptionMode = "none",
  rulesYear = 2026,
  rulesVerified = false,
  rulesSource = null
}) {
  if (!String(municipalityCode ?? "").trim() ||
      !String(municipalityName ?? "").trim()) {
    throw new TypeError("Codice e denominazione del Comune obbligatori");
  }
  if (Number(rulesYear) !== 2026 || rulesVerified !== true ||
      typeof rulesSource !== "string" || !rulesSource.trim()) {
    throw new TypeError("Serve la delibera comunale ufficiale verificata per l'anno 2026");
  }
  const calculation = calculateMunicipalAddizionale({
    taxableIncome,
    ratePercent,
    brackets,
    exemptionThreshold,
    exemptionMode
  });
  return {
    taxYear: 2026,
    municipalityCode: String(municipalityCode).trim(),
    municipalityName: String(municipalityName).trim(),
    ...calculation,
    rulesSource: rulesSource.trim(),
    rulesVerified: true,
    requiresDomicileDateCheck: true
  };
}
