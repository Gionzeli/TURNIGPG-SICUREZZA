/**
 * INPS contribution calculation for Italian private-sector employees.
 *
 * The statutory 33% IVS rate is NOT treated as the employee's personal
 * withholding rate. The employer/employee split and all other contribution
 * rates must be supplied from the employer's dated INPS/UniEmens profile.
 * No generic sector profile is guessed.
 */
export const INPS_LIMITS_2026 = Object.freeze({
  taxYear: 2026,
  dailyMinimumCents: 5813,
  annualContributionMaximumCents: 12229500,
  additionalEmployeeRateThresholdCents: 5622400,
  additionalEmployeeRate: 0.01,
  ivsGeneralRate: 0.33,
  ivsReference: "INPS circolare 6/2026"
});

const toCents = value => {
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value * 100) : null;
  if (typeof value !== "string") return null;
  let s = value.trim().replace(/[€\s\u00a0]/g, "");
  if (/^-?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
const euros = cents => Number((cents / 100).toFixed(2));

function validRate(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

/**
 * profile must be an employer-specific, dated contribution profile:
 * { status:"source_verified", validFrom, validTo, source, rates:[
 *   {code,label,employeeRate,employerRate}
 * ] }
 * Rates are decimals (e.g. 0.0919). The caller must pass the INPS taxable
 * base after applying the correct daily minimum, exclusions and ceilings.
 */
export function calculateInpsContributions({
  taxableBase,
  competenceDate,
  profile,
  yearToDateContributionBase = null,
  applyAdditionalOnePercent = false
} = {}) {
  const baseInput = toCents(taxableBase);
  const ytdInput = yearToDateContributionBase == null ? null : toCents(yearToDateContributionBase);
  const reasons = [];
  if (baseInput === null || baseInput < 0) reasons.push("taxable_base_missing_or_invalid");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(competenceDate || ""))) reasons.push("competence_date_missing_or_invalid");
  if (!profile || profile.status !== "source_verified") reasons.push("employer_specific_inps_profile_not_verified");
  if (profile && (!profile.validFrom || competenceDate < profile.validFrom || (profile.validTo && competenceDate > profile.validTo))) reasons.push("inps_profile_not_valid_for_competence_date");
  if (profile && (!Array.isArray(profile.rates) || !profile.rates.length || !profile.source)) reasons.push("inps_profile_rates_or_source_missing");
  if (profile?.rates?.some(item => !item.code || !item.label || !validRate(item.employeeRate) || !validRate(item.employerRate))) reasons.push("inps_profile_contains_invalid_rate");
  if (applyAdditionalOnePercent && (ytdInput === null || ytdInput < 0)) reasons.push("year_to_date_contribution_base_required_for_additional_one_percent");
  if (reasons.length) return {
    status: "incomplete", eligibleForCalculation: false, employeeTotal: null,
    employerTotal: null, combinedTotal: null, lines: [], reasons,
    note: "Nessuna aliquota aziendale viene ipotizzata. Occorre il profilo contributivo INPS/UniEmens dell'azienda valido per la competenza."
  };

  const annualCap = competenceDate.startsWith("2026-") ? INPS_LIMITS_2026.annualContributionMaximumCents : null;
  const base = annualCap === null ? baseInput : Math.min(baseInput, Math.max(0, annualCap - (ytdInput ?? 0)));
  const lines = profile.rates.map(item => ({
    code: item.code, label: item.label,
    employeeRate: item.employeeRate, employerRate: item.employerRate,
    taxableBase: euros(base),
    employeeAmount: euros(Math.round(base * item.employeeRate)),
    employerAmount: euros(Math.round(base * item.employerRate)),
    source: profile.source
  }));
  let additionalEmployeeAmount = 0;
  if (applyAdditionalOnePercent && competenceDate.startsWith("2026-")) {
    const before = Math.max(0, Math.min(ytdInput, INPS_LIMITS_2026.additionalEmployeeRateThresholdCents));
    const after = Math.max(0, ytdInput + base - INPS_LIMITS_2026.additionalEmployeeRateThresholdCents);
    const incremental = Math.max(0, after - Math.max(0, ytdInput - INPS_LIMITS_2026.additionalEmployeeRateThresholdCents));
    additionalEmployeeAmount = Math.round(incremental * INPS_LIMITS_2026.additionalEmployeeRate);
    lines.push({
      code: "IVS_ADDITIONAL_1_PERCENT", label: "Contributo IVS aggiuntivo 1%",
      employeeRate: 0.01, employerRate: 0, taxableBase: euros(incremental),
      employeeAmount: euros(additionalEmployeeAmount), employerAmount: 0,
      source: "INPS circolare 6/2026"
    });
  }
  const employeeCents = lines.reduce((sum, item) => sum + Math.round(item.employeeAmount * 100), 0);
  const employerCents = lines.reduce((sum, item) => sum + Math.round(item.employerAmount * 100), 0);
  return {
    status: "calculated", eligibleForCalculation: true,
    taxableBase: euros(base), employeeTotal: euros(employeeCents),
    employerTotal: euros(employerCents), combinedTotal: euros(employeeCents + employerCents),
    additionalEmployeeAmount: euros(additionalEmployeeAmount),
    lines, profileSource: profile.source,
    note: "Calcolo limitato alle aliquote del profilo aziendale verificato fornito. Il minimale giornaliero e le esclusioni imponibili devono essere determinati prima di passare la base imponibile."
  };
}
