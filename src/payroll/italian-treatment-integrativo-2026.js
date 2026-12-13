const EURO = value => Math.round((value + Number.EPSILON) * 100) / 100;

const QUALIFYING_DEDUCTION_FIELDS = Object.freeze([
  "familyDeductions",
  "agriculturalLoanInterestDeductions",
  "principalResidenceMortgageInterestDeductions",
  "legacyBuildingAndEnergyInstallmentDeductions",
  "otherLegacyInstallmentDeductions"
]);

function amount(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new TypeError(label + " non valido: inserire un importo esplicito, anche zero");
  }
  return number;
}

function daysRatio(days) {
  const value = Number(days);
  if (!Number.isInteger(value) || value < 0 || value > 365) {
    throw new TypeError("Giorni di lavoro non validi: usare un valore da 0 a 365");
  }
  return value / 365;
}

function qualifyingDeductionsTotal(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Detrazioni ammesse aggiuntive obbligatorie come voci separate");
  }
  let total = 0;
  for (const field of QUALIFYING_DEDUCTION_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(value, field)) {
      throw new TypeError("Voce di detrazione ammessa mancante: " + field + " (indicare anche zero)");
    }
    total += amount(value[field], field);
  }
  return EURO(total);
}

/**
 * Annual eligibility and conguaglio for the Italian trattamento integrativo.
 *
 * incomeBaseForTreatmentIntegrativo must already be classified according to
 * the statutory rules: include exempt researcher/impatriate income and rents
 * taxed under cedolare secca, and exclude the principal home and appurtenances.
 * incomeBaseReviewed is a mandatory confirmation of that classification.
 *
 * For the 15k-28k band, only the enumerated statutory deduction categories are
 * accepted, each as an explicit amount including zero. The caller supplies
 * annual tax amounts calculated on the correct tax bases. alreadyPaid is the
 * total actually disbursed (CU point 391), not an amount merely recognized.
 *
 * This function does not calculate IRPEF, tax bases, or final net pay.
 */
export function calculateTrattamentoIntegrativo2026({
  incomeBaseForTreatmentIntegrativo,
  incomeBaseReviewed,
  employmentIncome,
  employmentDays,
  employmentCategoryEligible = false,
  employmentGrossTax,
  employmentDeduction,
  totalGrossTax = null,
  qualifyingDeductionsBeyondEmployment = null,
  alreadyPaid
}) {
  const total = amount(incomeBaseForTreatmentIntegrativo, "Reddito complessivo per trattamento integrativo");
  const employment = amount(employmentIncome, "Reddito lavoro dipendente");
  const ratio = daysRatio(employmentDays);
  const paid = amount(alreadyPaid, "Trattamento integrativo effettivamente erogato");
  if (typeof incomeBaseReviewed !== "boolean" || !incomeBaseReviewed) {
    throw new TypeError("Base reddituale per trattamento integrativo non verificata");
  }
  if (typeof employmentCategoryEligible !== "boolean" || !employmentCategoryEligible) {
    throw new TypeError("Categoria di reddito ammessa non confermata");
  }
  if (employment > 0 && ratio === 0) {
    throw new TypeError("I giorni di lavoro sono obbligatori se il reddito da lavoro è positivo");
  }

  const employmentTax = amount(employmentGrossTax, "Imposta lorda sui redditi di lavoro agevolabili");
  const deduction = amount(employmentDeduction, "Detrazione lavoro dipendente art. 13");
  const thresholdAdjustment = 75 * ratio;
  let annualEntitlement = 0;
  let route = "not-eligible";
  let reason = "Reddito complessivo rilevante superiore a 28.000 euro.";
  let qualifyingExcess = null;
  let qualifyingDeductions = null;

  const comparisonDeduction = Math.max(0, deduction - thresholdAdjustment);
  const employmentCapienzaConditionMet = employmentTax > comparisonDeduction;

  if (total <= 15000) {
    route = "income-up-to-15000";
    annualEntitlement = employmentCapienzaConditionMet ? 1200 * ratio : 0;
    reason = employmentCapienzaConditionMet
      ? null
      : "L'imposta lorda sui redditi agevolabili non supera la detrazione art. 13 ridotta di 75 euro rapportati ai giorni di lavoro.";
  } else if (total <= 28000) {
    route = "income-15000-to-28000";
    if (!employmentCapienzaConditionMet) {
      reason = "Manca il requisito preliminare di capienza dell'imposta lorda sui redditi di lavoro rispetto alla detrazione art. 13 ridotta di 75 euro rapportati ai giorni.";
    } else {
      if (totalGrossTax === null) {
        throw new TypeError("Imposta lorda complessiva obbligatoria per redditi oltre 15.000 euro");
      }
      const grossTax = amount(totalGrossTax, "Imposta lorda complessiva");
      const otherDeductions = qualifyingDeductionsTotal(qualifyingDeductionsBeyondEmployment);
      qualifyingDeductions = EURO(deduction + otherDeductions);
      qualifyingExcess = EURO(qualifyingDeductions - grossTax);
      annualEntitlement = qualifyingExcess > 0
        ? Math.min(1200 * ratio, qualifyingExcess)
        : 0;
      reason = annualEntitlement > 0
        ? null
        : "Le sole detrazioni ammesse non superano l'imposta lorda complessiva.";
    }
  }

  annualEntitlement = EURO(annualEntitlement);
  const balance = EURO(annualEntitlement - paid);
  return {
    taxYear: 2026,
    route,
    eligible: annualEntitlement > 0,
    employmentDays: Number(employmentDays),
    prorata: EURO(ratio),
    incomeBaseForTreatmentIntegrativo: EURO(total),
    employmentIncome: EURO(employment),
    annualEntitlement,
    alreadyPaid: EURO(paid),
    balanceToPay: balance > 0 ? balance : 0,
    amountPotentiallyToRecover: balance < 0 ? EURO(-balance) : 0,
    balance,
    qualifyingDeductions,
    qualifyingDeductionsExcess: qualifyingExcess,
    employmentCapienzaConditionMet,
    employmentCapienzaThreshold: EURO(comparisonDeduction),
    recoveryRequiresWithholdingAndStatutoryChecks: balance < 0,
    legalEligibilityDetermined: false,
    note: "Stima annuale/conguaglio preliminare: verificare reddito complessivo fiscale, redditi esclusi/inclusi, imposta lorda corretta e sole detrazioni ammesse. Il trattamento già pagato deve provenire dalle CU effettivamente erogate. Non sostituisce il conguaglio del sostituto d'imposta o la dichiarazione."
  };
}

export const TRATTAMENTO_INTEGRATIVO_2026_QUALIFYING_DEDUCTION_FIELDS = QUALIFYING_DEDUCTION_FIELDS;
