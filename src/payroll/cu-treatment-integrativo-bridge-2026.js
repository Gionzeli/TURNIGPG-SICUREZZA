import { calculateTrattamentoIntegrativo2026 } from "./italian-treatment-integrativo-2026.js";

/**
 * Connects the multiple-CU aggregation result to the annual treatment
 * integrativo calculation without re-entering employment income, unique work
 * days, or amounts actually paid. Tax bases and tax calculations remain
 * explicit reviewed inputs; this bridge does not infer them from CU totals.
 */
export function calculateTrattamentoIntegrativoFromMultipleCU2026({
  aggregatedCertificates,
  incomeBaseForTreatmentIntegrativo,
  incomeBaseReviewed,
  employmentCategoryEligible,
  employmentGrossTax,
  employmentDeduction,
  totalGrossTax = null,
  qualifyingDeductionsBeyondEmployment = null
}) {
  if (!aggregatedCertificates ||
      aggregatedCertificates.status !== "aggregated-explicit-cu-values-review-required" ||
      !aggregatedCertificates.amounts ||
      !Number.isInteger(aggregatedCertificates.distinctEmploymentDays) ||
      aggregatedCertificates.distinctEmploymentDays < 0 ||
      aggregatedCertificates.distinctEmploymentDays > 365) {
    throw new TypeError("Risultato di aggregazione CU non valido o non verificato");
  }

  const employmentIncome = Number(aggregatedCertificates.amounts.employmentIncome);
  const alreadyPaid = Number(aggregatedCertificates.amounts.treatmentIntegrativoEffectivePaid);
  if (!Number.isFinite(employmentIncome) || employmentIncome < 0 ||
      !Number.isFinite(alreadyPaid) || alreadyPaid < 0) {
    throw new TypeError("Importi aggregati delle CU non validi");
  }

  return calculateTrattamentoIntegrativo2026({
    incomeBaseForTreatmentIntegrativo,
    incomeBaseReviewed,
    employmentIncome,
    employmentDays: aggregatedCertificates.distinctEmploymentDays,
    employmentCategoryEligible,
    employmentGrossTax,
    employmentDeduction,
    totalGrossTax,
    qualifyingDeductionsBeyondEmployment,
    alreadyPaid
  });
}
