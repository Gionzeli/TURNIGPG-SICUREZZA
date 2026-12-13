import { reconcileAnnualPayrollSettlementWithEmployeeReliefs2026 } from "./annual-tax-reconciliation-2026.js";

const REQUIRED_WITHHELD_FIELDS = Object.freeze([
  "withheldIrpef",
  "withheldRegionalAddizionale",
  "withheldMunicipalAddizionaleTaxYearAdvance",
  "withheldMunicipalAddizionaleTaxYearBalance",
  "withheldMunicipalAddizionaleFollowingYearAdvance",
  "withheldEmployeeSocialContribution",
  "withheldSubstituteTaxes",
  "treatmentIntegrativoPaid",
  "treatmentIntegrativoEffectivePaid"
]);

function explicitAmount(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new TypeError(label + " non valido: serve un importo esplicito, anche zero");
  }
  return number;
}

/**
 * Bridges reviewed annual expectations to the CU aggregator's deduplicated
 * withholding totals. The aggregation must already have resolved replaced
 * and consolidated certificates. The TI result must come from the same
 * aggregation, so paid amounts, employment income and unique work days cannot
 * silently drift between calculations.
 *
 * Expected annual tax bases/rates remain explicit reviewed inputs. This
 * bridge never maps reported gross IRPEF to a tax base or infers tax rates.
 */
export function reconcileAnnualPayrollSettlementFromMultipleCU2026({
  aggregatedCertificates,
  trattamentoIntegrativoResult,
  employeeTaxReliefs,
  expectedAnnualAmounts
}) {
  if (!aggregatedCertificates ||
      aggregatedCertificates.status !== "aggregated-explicit-cu-values-review-required" ||
      !aggregatedCertificates.amounts ||
      !Number.isInteger(aggregatedCertificates.distinctEmploymentDays) ||
      aggregatedCertificates.distinctEmploymentDays < 0 ||
      aggregatedCertificates.distinctEmploymentDays > 365) {
    throw new TypeError("Aggregazione CU non valida o non verificata");
  }
  if (!trattamentoIntegrativoResult ||
      trattamentoIntegrativoResult.taxYear !== 2026 ||
      !Number.isFinite(Number(trattamentoIntegrativoResult.annualEntitlement)) ||
      !Number.isFinite(Number(trattamentoIntegrativoResult.alreadyPaid))) {
    throw new TypeError("Risultato trattamento integrativo 2026 non valido");
  }
  if (!expectedAnnualAmounts || typeof expectedAnnualAmounts !== "object" || Array.isArray(expectedAnnualAmounts)) {
    throw new TypeError("Importi annuali attesi obbligatori");
  }

  const amounts = aggregatedCertificates.amounts;
  for (const field of REQUIRED_WITHHELD_FIELDS) {
    explicitAmount(amounts[field], "Totale CU " + field);
  }
  const aggregatedPaid = explicitAmount(amounts.treatmentIntegrativoEffectivePaid, "Trattamento integrativo effettivamente pagato nelle CU");
  const resultPaid = explicitAmount(trattamentoIntegrativoResult.alreadyPaid, "Trattamento integrativo già pagato");
  const aggregatedEmploymentIncome = explicitAmount(amounts.employmentIncome, "Reddito lavoro dipendente CU");
  const resultEmploymentIncome = explicitAmount(trattamentoIntegrativoResult.employmentIncome, "Reddito lavoro del calcolo TI");
  if (Math.round(aggregatedPaid * 100) !== Math.round(resultPaid * 100)) {
    throw new TypeError("Trattamento integrativo pagato non coincide con le CU aggregate");
  }
  if (Math.round(aggregatedEmploymentIncome * 100) !== Math.round(resultEmploymentIncome * 100)) {
    throw new TypeError("Reddito da lavoro non coincide con le CU aggregate");
  }
  if (Number(trattamentoIntegrativoResult.employmentDays) !== aggregatedCertificates.distinctEmploymentDays) {
    throw new TypeError("Giorni di lavoro del trattamento integrativo non coincidono con le CU aggregate");
  }

  const reconciliation = reconcileAnnualPayrollSettlementWithEmployeeReliefs2026({
    employeeTaxReliefs,
    annualSettlementAmounts: {
      ...expectedAnnualAmounts,
      treatmentIntegrativoEntitlement: trattamentoIntegrativoResult.annualEntitlement,
      withheldIrpef: amounts.withheldIrpef,
      withheldRegionalAddizionale: amounts.withheldRegionalAddizionale,
      withheldMunicipalAddizionale: amounts.withheldMunicipalAddizionaleTaxYearAdvance + amounts.withheldMunicipalAddizionaleTaxYearBalance,
      withheldEmployeeSocialContribution: amounts.withheldEmployeeSocialContribution,
      withheldSubstituteTaxes: amounts.withheldSubstituteTaxes,
      treatmentIntegrativoAlreadyPaid: aggregatedPaid
    }
  });

  return {
    taxYear: 2026,
    includedCertificateIds: aggregatedCertificates.includedCertificateIds,
    excludedSupersededCertificateIds: aggregatedCertificates.excludedSupersededCertificateIds,
    excludedConsolidatedCertificateIds: aggregatedCertificates.excludedConsolidatedCertificateIds,
    distinctEmploymentDays: aggregatedCertificates.distinctEmploymentDays,
    certificateReportedGrossIrpefReference: amounts.reportedGrossIrpef,
    municipalAddizionaleWithheldForTaxYear: amounts.withheldMunicipalAddizionaleTaxYearAdvance + amounts.withheldMunicipalAddizionaleTaxYearBalance,
    municipalAddizionaleAdvanceForFollowingYearExcluded: amounts.withheldMunicipalAddizionaleFollowingYearAdvance,
    certificateTreatmentIntegrativoPoint391Total: amounts.treatmentIntegrativoPaid,
    certificateTreatmentIntegrativoPreviousEmployersPaid: amounts.treatmentIntegrativoPreviousEmployersPaid,
    certificateTreatmentIntegrativoPreviousEmployersRecovered: amounts.treatmentIntegrativoPreviousEmployersRecovered,
    reconciliation,
    status: "annual-reconciliation-from-reviewed-cu-values",
    note: "Le ritenute effettive provengono dalle CU attive dopo esclusione delle CU sostituite/conguagliate. Le imposte attese restano input separati e verificati. Il valore IRPEF lorda riportato dalle CU è mostrato solo come riferimento e non viene usato come imponibile o come imposta attesa. Il trattamento integrativo è confrontato una sola volta con il totale effettivamente erogato; gli importi riconosciuti ma non erogati sono esclusi. Per l’addizionale comunale, acconto e saldo relativi all’anno d’imposta vengono sommati, mentre l’acconto relativo all’anno successivo è escluso dal conguaglio dell’anno corrente."
  };
}
