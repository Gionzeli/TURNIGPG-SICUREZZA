const EURO = value => Math.round((value + Number.EPSILON) * 100) / 100;

function amount(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new TypeError(label + " non valido");
  return number;
}

function daysRatio(days) {
  const value = Number(days);
  if (!Number.isInteger(value) || value < 0 || value > 365) {
    throw new TypeError("Giorni di lavoro non validi: usare un valore da 0 a 365");
  }
  return value / 365;
}

/**
 * Annual eligibility and conguaglio for the Italian trattamento integrativo.
 * The caller must provide tax amounts calculated on the correct tax bases and
 * the aggregate of only the deductions admitted by DL 3/2020 art. 1.
 *
 * The function does not infer eligibility from job title, CCNL, or gross pay.
 * It returns the annual entitlement and the balance against amounts already
 * paid by one or more withholding agents.
 */
export function calculateTrattamentoIntegrativo2026({
  totalIncome,
  employmentIncome,
  employmentDays,
  employmentCategoryEligible = false,
  employmentGrossTax,
  employmentDeduction,
  totalGrossTax = null,
  qualifyingDeductionsBeyondEmployment = null,
  alreadyPaid = 0
}) {
  const total = amount(totalIncome, "Reddito complessivo");
  const employment = amount(employmentIncome, "Reddito lavoro dipendente");
  const ratio = daysRatio(employmentDays);
  const paid = amount(alreadyPaid, "Trattamento integrativo già erogato");
  if (typeof employmentCategoryEligible !== "boolean" || !employmentCategoryEligible) {
    throw new TypeError("Categoria di reddito ammessa non confermata");
  }
  if (employment > 0 && ratio === 0) {
    throw new TypeError("I giorni di lavoro sono obbligatori se il reddito da lavoro è positivo");
  }

  const employmentTax = amount(employmentGrossTax, "Imposta lorda sui redditi di lavoro");
  const deduction = amount(employmentDeduction, "Detrazione lavoro dipendente");
  const thresholdAdjustment = 75 * ratio;
  let annualEntitlement = 0;
  let route = "not-eligible";
  let reason = "Reddito complessivo oltre 28.000 euro o requisiti non soddisfatti.";
  let qualifyingExcess = null;

  if (total <= 15000) {
    route = "income-up-to-15000";
    const comparisonDeduction = Math.max(0, deduction - thresholdAdjustment);
    const conditionMet = employmentTax > comparisonDeduction;
    annualEntitlement = conditionMet ? 1200 * ratio : 0;
    reason = conditionMet
      ? null
      : "Imposta lorda da lavoro non superiore alla detrazione lavoro dipendente ridotta di 75 euro rapportati ai giorni.";
  } else if (total <= 28000) {
    route = "income-15000-to-28000";
    if (totalGrossTax === null || qualifyingDeductionsBeyondEmployment === null) {
      throw new TypeError("Per redditi oltre 15.000 euro servono imposta lorda complessiva e detrazioni ulteriori ammesse");
    }
    const grossTax = amount(totalGrossTax, "Imposta lorda complessiva");
    const otherDeductions = amount(
      qualifyingDeductionsBeyondEmployment,
      "Altre detrazioni ammesse"
    );
    qualifyingExcess = EURO(deduction + otherDeductions - grossTax);
    annualEntitlement = qualifyingExcess > 0
      ? Math.min(1200 * ratio, qualifyingExcess)
      : 0;
    reason = annualEntitlement > 0
      ? null
      : "Le detrazioni ammesse non superano l'imposta lorda complessiva.";
  }

  annualEntitlement = EURO(annualEntitlement);
  const balance = EURO(annualEntitlement - paid);
  return {
    taxYear: 2026,
    route,
    eligible: annualEntitlement > 0,
    employmentDays: Number(employmentDays),
    prorata: EURO(ratio),
    annualEntitlement,
    alreadyPaid: EURO(paid),
    balanceToPay: balance > 0 ? balance : 0,
    amountPotentiallyToRecover: balance < 0 ? EURO(-balance) : 0,
    qualifyingDeductionsExcess: qualifyingExcess,
    recoveryRequiresWithholdingAndStatutoryChecks: balance < 0,
    note: "Stima annuale/conguaglio: verificare reddito complessivo fiscale, redditi esclusi, imposta lorda corretta e sole detrazioni ammesse. Non sostituisce il conguaglio del sostituto d'imposta o la dichiarazione."
  };
}
