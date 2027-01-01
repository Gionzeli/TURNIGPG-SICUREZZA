/**
 * Italian employee-tax rules for tax year 2026 only.
 * Annual calculations are not a monthly payroll withholding engine.
 * Each special regime is opt-in only after its eligibility facts are supplied.
 */

export const TAX_RULESET_2026 = Object.freeze({
  version: 1,
  taxYear: 2026,
  irpefBrackets: Object.freeze([
    Object.freeze({ upToCents: 2800000, rate: 0.23 }),
    Object.freeze({ upToCents: 5000000, rate: 0.33 }),
    Object.freeze({ upToCents: null, rate: 0.43 })
  ]),
  pugliaRegionalSurcharge: Object.freeze([
    Object.freeze({ upToCents: 1500000, rate: 0.0133 }),
    Object.freeze({ upToCents: 2800000, rate: 0.0213 }),
    Object.freeze({ upToCents: 5000000, rate: 0.0323 }),
    Object.freeze({ upToCents: null, rate: 0.0333 })
  ]),
  shiftPremiumSubstituteTax: Object.freeze({
    rate: 0.15,
    annualCapCents: 150000,
    priorYearIncomeLimitCents: 4000000,
    validFrom: "2026-01-01",
    validTo: "2026-12-31",
    law: "Legge 30 dicembre 2025, n. 199, art. 1, commi 10-11"
  }),
  contractRenewalIncreaseTax: Object.freeze({
    rate: 0.05,
    priorYearIncomeLimitCents: 3300000,
    renewalSignedFrom: "2024-01-01",
    renewalSignedTo: "2026-12-31",
    validFrom: "2026-01-01",
    validTo: "2026-12-31",
    law: "Legge 30 dicembre 2025, n. 199, art. 1, comma 7"
  }),
  sources: Object.freeze({
    law2026: "https://www.normattiva.it/atto/caricaDettaglioAtto?atto.articolo.numero=0&atto.articolo.sottoArticolo=1&atto.articolo.sottoArticolo1=0&atto.codiceRedazionale=25G00212&atto.dataPubblicazioneGazzetta=2025-12-30",
    cameraIrpef: "https://temi.camera.it/leg19/temi/19_tl18_irpef.html",
    puglia: "https://politiche-energetiche.regione.puglia.it/web/tributi/addizionale-regionale-irpef/aliquote"
  })
});

function toCents(value) {
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value * 100) : null;
  if (typeof value !== "string") return null;
  let s = value.trim().replace(/[€\s]/g, "");
  if (!s) return null;
  if (/^-?\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

function euros(cents) {
  return Number((cents / 100).toFixed(2));
}

function progressiveTax(baseCents, brackets) {
  let remaining = Math.max(0, baseCents);
  let lower = 0;
  let tax = 0;
  const breakdown = [];
  for (const bracket of brackets) {
    if (remaining <= 0) break;
    const width = bracket.upToCents == null ? remaining : Math.max(0, bracket.upToCents - lower);
    const taxable = Math.min(remaining, width);
    const amount = Math.round(taxable * bracket.rate);
    breakdown.push({ taxableBase: euros(taxable), rate: bracket.rate, tax: euros(amount) });
    tax += amount;
    remaining -= taxable;
    if (bracket.upToCents != null) lower = bracket.upToCents;
  }
  return { taxableIncome: euros(Math.max(0, baseCents)), tax: euros(tax), taxCents: tax, breakdown };
}

export function calculateIrpefGrossAnnual(taxableIncome) {
  const base = toCents(taxableIncome);
  if (base === null || base < 0) throw new TypeError("taxableIncome must be a non-negative euro amount");
  return { ...progressiveTax(base, TAX_RULESET_2026.irpefBrackets), taxYear: 2026, excludesDeductionsAndCredits: true };
}

export function calculatePugliaRegionalSurchargeAnnual(taxableIncome) {
  const base = toCents(taxableIncome);
  if (base === null || base < 0) throw new TypeError("taxableIncome must be a non-negative euro amount");
  return { ...progressiveTax(base, TAX_RULESET_2026.pugliaRegionalSurcharge), taxYear: 2026, excludesAnySpecialFamilyRelief: true };
}

export function calculate2026ShiftPremiumSubstituteTax({
  qualifyingAmount,
  priorYearEmploymentIncome,
  privateSectorEmployee,
  writtenWaiver = false,
  previouslyTaxedAmount = 0
} = {}) {
  const amount = toCents(qualifyingAmount);
  const income = toCents(priorYearEmploymentIncome);
  const used = toCents(previouslyTaxedAmount) ?? 0;
  const reasons = [];
  if (amount === null || amount < 0) reasons.push("qualifyingAmount_missing_or_invalid");
  if (income === null || income < 0) reasons.push("priorYearEmploymentIncome_missing_or_invalid");
  if (privateSectorEmployee !== true) reasons.push("private_sector_employee_not_confirmed");
  if (writtenWaiver === true) reasons.push("written_waiver");
  if (used < 0 || used > TAX_RULESET_2026.shiftPremiumSubstituteTax.annualCapCents) reasons.push("previouslyTaxedAmount_invalid");
  if (income !== null && income > TAX_RULESET_2026.shiftPremiumSubstituteTax.priorYearIncomeLimitCents) reasons.push("prior_year_income_over_40000");
  if (reasons.length) return { eligible: false, status: "not_applicable_or_incomplete", taxableAmount: 0, tax: 0, reasons };
  const remainingCap = Math.max(0, TAX_RULESET_2026.shiftPremiumSubstituteTax.annualCapCents - used);
  const taxable = Math.min(amount, remainingCap);
  return {
    eligible: true,
    status: "eligible",
    rate: TAX_RULESET_2026.shiftPremiumSubstituteTax.rate,
    taxableAmount: euros(taxable),
    tax: euros(Math.round(taxable * TAX_RULESET_2026.shiftPremiumSubstituteTax.rate)),
    capRemainingAfter: euros(remainingCap - taxable),
    contributionsRemainOrdinary: true,
    law: TAX_RULESET_2026.shiftPremiumSubstituteTax.law
  };
}

export function calculate2026ContractRenewalIncreaseTax({
  qualifyingIncrease,
  priorYearEmploymentIncome,
  privateSectorEmployee,
  renewalSignedDate,
  writtenWaiver = false
} = {}) {
  const amount = toCents(qualifyingIncrease);
  const income = toCents(priorYearEmploymentIncome);
  const reasons = [];
  if (amount === null || amount < 0) reasons.push("qualifyingIncrease_missing_or_invalid");
  if (income === null || income < 0) reasons.push("priorYearEmploymentIncome_missing_or_invalid");
  if (privateSectorEmployee !== true) reasons.push("private_sector_employee_not_confirmed");
  if (typeof renewalSignedDate !== "string" || renewalSignedDate < "2024-01-01" || renewalSignedDate > "2026-12-31") reasons.push("renewal_date_outside_eligible_period_or_missing");
  if (writtenWaiver === true) reasons.push("written_waiver");
  if (income !== null && income > TAX_RULESET_2026.contractRenewalIncreaseTax.priorYearIncomeLimitCents) reasons.push("prior_year_income_over_33000");
  if (reasons.length) return { eligible: false, status: "not_applicable_or_incomplete", taxableAmount: 0, tax: 0, reasons };
  return {
    eligible: true,
    status: "eligible",
    rate: TAX_RULESET_2026.contractRenewalIncreaseTax.rate,
    taxableAmount: euros(amount),
    tax: euros(Math.round(amount * TAX_RULESET_2026.contractRenewalIncreaseTax.rate)),
    law: TAX_RULESET_2026.contractRenewalIncreaseTax.law
  };
}

/**
 * Municipal surcharge from the official municipality/year profile.
 * The exemption threshold is a no-tax threshold: once exceeded, the
 * municipality's rate/brackets apply to the full taxable income unless the
 * official profile explicitly supplies a different method.
 */
export function calculateMunicipalSurchargeAnnual(taxableIncome, profile) {
  const base = toCents(taxableIncome);
  const reasons = [];
  if (base === null || base < 0) reasons.push("taxable_income_missing_or_invalid");
  if (!profile || profile.status !== "source_verified") reasons.push("municipal_rate_profile_not_verified");
  if (profile?.taxYear !== 2026) reasons.push("municipal_rate_profile_wrong_tax_year");
  if (!profile?.municipality || !profile?.source) reasons.push("municipality_or_official_source_missing");
  if (!Number.isInteger(profile?.exemptionThresholdCents) || profile.exemptionThresholdCents < 0) reasons.push("municipal_exemption_threshold_missing");
  if (!Array.isArray(profile?.brackets) || !profile.brackets.length || profile.brackets.some(b => !validMunicipalBracket(b))) reasons.push("municipal_brackets_missing_or_invalid");
  if (reasons.length) return { status: "incomplete", municipality: profile?.municipality || null, tax: null, reasons };
  if (base <= profile.exemptionThresholdCents) return {
    status: "calculated", municipality: profile.municipality, taxableIncome: euros(base),
    exemptionApplied: true, tax: 0, taxYear: 2026, source: profile.source
  };
  const result = progressiveTax(base, profile.brackets);
  return { status: "calculated", municipality: profile.municipality, taxableIncome: euros(base),
    exemptionApplied: false, tax: result.tax, breakdown: result.breakdown,
    taxYear: 2026, source: profile.source, note: "Aliquota comunale applicata secondo il profilo ufficiale del comune e la soglia di esenzione." };
}

function validMunicipalBracket(bracket) {
  return bracket && (bracket.upToCents === null || (Number.isInteger(bracket.upToCents) && bracket.upToCents > 0))
    && typeof bracket.rate === "number" && Number.isFinite(bracket.rate) && bracket.rate >= 0 && bracket.rate <= 1;
}
