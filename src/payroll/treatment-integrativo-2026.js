const EURO = value => Math.round((value + Number.EPSILON) * 100) / 100;

function nonNegative(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new TypeError(label + " non valido: inserire un importo esplicito, anche zero");
  }
  return number;
}

/**
 * Conservative 2026 treatment-integrativo check.
 *
 * The caller must supply the statutory income base for the benefit (including
 * exempt researcher/impatriate income and cedolare-secca rents, excluding the
 * principal home and appurtenances), the gross tax on qualifying employment
 * income only, and the art. 13 employee deduction. The 15k-28k branch is
 * intentionally unresolved until the full statutory set of qualifying
 * deductions is mapped and reviewed.
 *
 * This module calculates entitlement and the difference from the amount
 * actually paid (CU point 391); it does not calculate IRPEF or net pay.
 */
export function calculateTreatmentIntegrativo2026({
  incomeBaseForTreatmentIntegrativo,
  grossTaxOnEligibleEmploymentIncome,
  art13EmployeeDeduction,
  employmentDays,
  treatmentIntegrativoAlreadyPaid,
  eligibleEmploymentCategoryConfirmed,
  incomeBaseReviewed
}) {
  const income = nonNegative(incomeBaseForTreatmentIntegrativo, "Reddito complessivo per trattamento integrativo");
  const grossTax = nonNegative(grossTaxOnEligibleEmploymentIncome, "Imposta lorda sui redditi di lavoro agevolabili");
  const deduction = nonNegative(art13EmployeeDeduction, "Detrazione art. 13");
  const paid = nonNegative(treatmentIntegrativoAlreadyPaid, "Trattamento integrativo già erogato");
  const days = Number(employmentDays);
  if (!Number.isInteger(days) || days < 0 || days > 365) {
    throw new TypeError("Giorni di lavoro non validi: usare un valore da 0 a 365");
  }
  if (typeof eligibleEmploymentCategoryConfirmed !== "boolean" ||
      typeof incomeBaseReviewed !== "boolean") {
    throw new TypeError("Conferme di categoria reddituale e reddito complessivo obbligatorie");
  }

  const review = (status, reason) => ({
    taxYear: 2026,
    status,
    entitlement: null,
    alreadyPaid: EURO(paid),
    balance: null,
    reason,
    note: "Nessun credito o recupero stimato: completare la verifica dei requisiti e delle basi fiscali."
  });

  if (!incomeBaseReviewed) {
    return review("review-required", "Il reddito complessivo utile al trattamento integrativo non è stato verificato.");
  }
  if (!eligibleEmploymentCategoryConfirmed) {
    return review("eligibility-not-confirmed", "La presenza di redditi di lavoro dipendente o assimilati ammessi non è stata confermata.");
  }

  if (income > 15000 && income <= 28000) {
    return review(
      "requires-qualifying-deductions-review",
      "Per redditi superiori a 15.000 e fino a 28.000 euro occorre verificare tutte le detrazioni tassativamente rilevanti e confrontarle con l'imposta lorda complessiva. Il modulo non presume che siano presenti."
    );
  }

  let entitlement = 0;
  let thresholdForLowIncome = null;
  let reason = null;

  if (income <= 15000) {
    const workRatio = Math.floor((days / 365) * 10000) / 10000;
    thresholdForLowIncome = Math.max(0, deduction - 75 * workRatio);
    const conditionMet = grossTax > thresholdForLowIncome;
    entitlement = conditionMet ? EURO(1200 * workRatio) : 0;
    if (!conditionMet) {
      reason = "L'imposta lorda sui redditi agevolabili non supera la detrazione art. 13 ridotta di 75 euro rapportati al periodo di lavoro.";
    }
  } else {
    reason = "Il reddito complessivo supera 28.000 euro: il trattamento integrativo ordinario non spetta.";
  }

  entitlement = EURO(entitlement);
  const balance = EURO(entitlement - paid);
  return {
    taxYear: 2026,
    status: balance < 0
      ? "recovery-indicated-review-required"
      : balance > 0
        ? "additional-entitlement-indicated-review-required"
        : entitlement > 0
          ? "already-paid-in-full-review-required"
          : "not-entitled-review-required",
    incomeBaseForTreatmentIntegrativo: EURO(income),
    grossTaxOnEligibleEmploymentIncome: EURO(grossTax),
    art13EmployeeDeduction: EURO(deduction),
    employmentDays: days,
    lowIncomeEligibilityThreshold: thresholdForLowIncome === null ? null : EURO(thresholdForLowIncome),
    entitlement,
    alreadyPaid: EURO(paid),
    balance,
    balanceMeaning: balance < 0
      ? "possible-recovery"
      : balance > 0
        ? "possible-additional-credit"
        : "no-difference",
    reason,
    legalEligibilityDetermined: false,
    note: "Esito preliminare da verificare con tutte le CU e la dichiarazione annuale. Il saldo è la differenza aritmetica tra spettanza stimata e trattamento effettivamente erogato (CU punto 391); non è un calcolo definitivo del 730 o del netto."
  };
}
