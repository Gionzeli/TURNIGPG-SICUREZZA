const EURO = value => Math.round((value + Number.EPSILON) * 100) / 100;

function nonNegative(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new TypeError(label + " non valido");
  return number;
}

function employmentRatio(days) {
  const value = Number(days);
  if (!Number.isInteger(value) || value < 0 || value > 365) {
    throw new TypeError("Giorni di lavoro non validi: usare un valore da 0 a 365");
  }
  return fourDecimalRatio(value / 365);
}

function fourDecimalRatio(value) {
  return Math.floor((value + Number.EPSILON) * 10000) / 10000;
}

/**
 * Italian employee income-tax reliefs for tax year 2026.
 * Inputs are annual values, not monthly payslip values. The employee-category
 * eligibility flag must be confirmed by the caller; this is not for pension
 * income or other excluded income categories.
 *
 * The non-taxable sum is kept separate from IRPEF deductions because it does
 * not form part of taxable employment income.
 */
export function calculateEmployeeTaxReliefs2026({
  totalIncome,
  employmentIncome,
  employmentDays,
  employmentType = "permanent",
  employeeCategoryEligible = false
}) {
  const total = nonNegative(totalIncome, "Reddito complessivo");
  const employment = nonNegative(employmentIncome, "Reddito da lavoro dipendente");
  const ratio = employmentRatio(employmentDays);
  if (!["permanent", "fixed-term"].includes(employmentType)) {
    throw new TypeError("Tipologia contratto non valida");
  }
  if (typeof employeeCategoryEligible !== "boolean" || !employeeCategoryEligible) {
    throw new TypeError("Requisito di reddito da lavoro dipendente agevolabile non confermato");
  }
  if (employment > 0 && ratio === 0) {
    throw new TypeError("I giorni di lavoro sono obbligatori se il reddito da lavoro è positivo");
  }

  let ordinaryAnnual = 0;
  if (employment > 0 && ratio > 0 && total <= 15000) {
    const minimum = employmentType === "fixed-term" ? 1380 : 690;
    ordinaryAnnual = Math.max(1955, minimum);
  } else if (employment > 0 && ratio > 0 && total <= 28000) {
    ordinaryAnnual = 1910 + 1190 * fourDecimalRatio((28000 - total) / 13000);
  } else if (employment > 0 && ratio > 0 && total <= 50000) {
    ordinaryAnnual = 1910 * fourDecimalRatio((50000 - total) / 22000);
  }
  const includes65EuroIncrease = employment > 0 && ratio > 0 && total > 25000 && total <= 35000;
  if (includes65EuroIncrease) ordinaryAnnual += 65;
  const proratedOrdinaryDeduction = EURO(ordinaryAnnual * ratio);
  // Art. 13 TUIR: the €690 / €1,380 minimum is a floor on the
  // effective deduction after the work-period proration, not an annual
  // amount to prorate a second time.
  const minimumEmploymentDeduction = total <= 15000 && employment > 0 && ratio > 0
    ? (employmentType === "fixed-term" ? 1380 : 690)
    : 0;
  const employmentDeduction = Math.max(proratedOrdinaryDeduction, minimumEmploymentDeduction);

  let additionalAnnual = 0;
  if (employment > 0 && ratio > 0 && total > 20000 && total <= 32000) {
    additionalAnnual = 1000;
  } else if (employment > 0 && ratio > 0 && total > 32000 && total <= 40000) {
    additionalAnnual = 1000 * fourDecimalRatio((40000 - total) / 8000);
  }
  const additionalDeduction = EURO(additionalAnnual * ratio);

  let nonTaxableRatePercent = null;
  let nonTaxableSum = 0;
  let annualizedEmploymentIncome = 0;
  if (total <= 20000 && employment > 0 && ratio > 0) {
    annualizedEmploymentIncome = employment / ratio;
    if (annualizedEmploymentIncome <= 8500) nonTaxableRatePercent = 7.1;
    else if (annualizedEmploymentIncome <= 15000) nonTaxableRatePercent = 5.3;
    else nonTaxableRatePercent = 4.8;
    nonTaxableSum = EURO(employment * nonTaxableRatePercent / 100);
  }

  return {
    taxYear: 2026,
    totalIncome: EURO(total),
    employmentIncome: EURO(employment),
    employmentDays: Number(employmentDays),
    employmentType,
    employmentDeduction: {
      annualUnproratedAmount: EURO(ordinaryAnnual),
      proratedBeforeMinimum: proratedOrdinaryDeduction,
      statutoryMinimumApplied: minimumEmploymentDeduction > proratedOrdinaryDeduction,
      statutoryMinimumAmount: minimumEmploymentDeduction || null,
      proratedAmount: employmentDeduction,
      includes65EuroIncrease
    },
    additionalEmploymentDeduction: {
      annualUnproratedAmount: EURO(additionalAnnual),
      proratedAmount: additionalDeduction
    },
    nonTaxableEmploymentSum: {
      eligible: total <= 20000 && employment > 0,
      annualizedEmploymentIncome: EURO(annualizedEmploymentIncome),
      ratePercent: nonTaxableRatePercent,
      amount: nonTaxableSum,
      includedInTaxableIncome: false
    },
    totalEmployeeTaxDeductions: EURO(employmentDeduction + additionalDeduction),
    treatmentIntegrativo: null,
    familyDeductions: null,
    otherTaxCredits: null,
    note: "Calcolo annuale preliminare. Il trattamento integrativo, le detrazioni familiari, gli oneri personali, il conguaglio e le addizionali non sono inclusi. Verificare reddito complessivo, giorni di lavoro, tipologia e spettanza effettiva."
  };
}
