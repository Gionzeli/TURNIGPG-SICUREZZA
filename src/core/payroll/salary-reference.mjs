/**
 * Versioned salary-component reference for the phase-2 payroll engine.
 * Contractual reference tables are dated and source-identified. Employee-specific
 * seniority counts and allowances must be supplied separately and never inferred.
 */

export const SALARY_REFERENCE_SCHEMA_VERSION = 1;
const SECTIONS = ["gpg", "security", "portierato"];
const STATUSES = ["user_confirmed", "source_verified", "pending_verification"];
const SOURCE_TYPES = ["collective_agreement", "company_agreement", "payslip_observation", "user_entry"];
const COMPONENT_CODES = ["base_pay", "seniority_step", "fixed_allowance", "personal_allowance"];

export function parseItalianMoney(value) {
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

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}

export function validateSalaryComponent(component) {
  const errors = [];
  if (!component || typeof component !== "object") return ["component must be an object"];
  if (!component.id || typeof component.id !== "string") errors.push("id is required");
  if (component.ccnl !== "HV17") errors.push("only an explicit HV17 reference is accepted");
  if (!SECTIONS.includes(component.section)) errors.push("section is invalid");
  if (typeof component.level !== "string" || !component.level.trim()) errors.push("level is required");
  if (!COMPONENT_CODES.includes(component.code)) errors.push("component code is invalid");
  if (!STATUSES.includes(component.status)) errors.push("status is required or invalid");
  if (component.sourceType && !SOURCE_TYPES.includes(component.sourceType)) errors.push("sourceType is invalid");
  if (component.status !== "pending_verification" && (!Number.isSafeInteger(component.amountCents) || component.amountCents < 0)) errors.push("verified/user-confirmed amountCents must be a non-negative integer");
  if (component.status === "pending_verification" && component.amountCents != null) errors.push("pending component must not contain an applicable amount");
  if (!validDate(component.effectiveFrom)) errors.push("effectiveFrom must be a real ISO date");
  if (component.effectiveTo != null && !validDate(component.effectiveTo)) errors.push("effectiveTo must be a real ISO date or null");
  if (component.effectiveTo && validDate(component.effectiveFrom) && component.effectiveTo < component.effectiveFrom) errors.push("effectiveTo precedes effectiveFrom");
  if (component.status !== "pending_verification" && (!component.sourceType || !String(component.evidence || "").trim())) errors.push("an identified source and evidence are required");
  return errors;
}

export function makeSalaryComponent(input = {}) {
  const amountCents = input.status === "pending_verification" ? null : parseItalianMoney(input.amount);
  const component = {
    id: String(input.id || ""),
    ccnl: String(input.ccnl || ""),
    section: String(input.section || ""),
    level: String(input.level || "").trim(),
    code: String(input.code || ""),
    amountCents,
    unit: "EUR_PER_MONTH",
    status: String(input.status || "pending_verification"),
    sourceType: input.sourceType == null ? null : String(input.sourceType),
    effectiveFrom: input.effectiveFrom == null ? null : String(input.effectiveFrom),
    effectiveTo: input.effectiveTo == null || input.effectiveTo === "" ? null : String(input.effectiveTo),
    evidence: String(input.evidence || "").slice(0, 500)
  };
  return { component, errors: validateSalaryComponent(component) };
}


/**
 * Published HV17 GPG consolidated monthly minimums.
 * Source: Filcams CGIL, "Vigilanza privata e Servizi di sicurezza - 16 febbraio 2024",
 * tables effective 01/04/2026 and 01/12/2026.
 * Amounts are monthly consolidated pay; seniority steps and individual allowances
 * remain separate and must not be added unless independently verified.
 */
const HV17_GPG_BASE_PAY_TABLES = Object.freeze([
  { effectiveFrom: "2026-04-01", effectiveTo: "2026-11-30", amounts: { Q: "2.319,03", "1": "1.992,60", "2": "1.860,38", "3": "1.651,31", "4": "1.468,88", "5": "1.393,87", "6": "1.293,87" } },
  { effectiveFrom: "2026-12-01", effectiveTo: "2026-12-31", amounts: { Q: "2.434,74", "1": "2.086,89", "2": "1.946,09", "3": "1.723,31", "4": "1.528,88", "5": "1.450,44", "6": "1.350,44" } }
]);

export const HV17_GPG_BASE_PAY_COMPONENTS = Object.freeze(
  HV17_GPG_BASE_PAY_TABLES.flatMap(table =>
    Object.entries(table.amounts).map(([level, amount]) => Object.freeze({
      id: `HV17-GPG-BASE-${level}-${table.effectiveFrom}`,
      ccnl: "HV17",
      section: "gpg",
      level,
      code: "base_pay",
      amountCents: parseItalianMoney(amount),
      unit: "EUR_PER_MONTH",
      status: "source_verified",
      sourceType: "collective_agreement",
      effectiveFrom: table.effectiveFrom,
      effectiveTo: table.effectiveTo,
      evidence: "Filcams CGIL, tabelle Vigilanza Privata 2023-2026; paga conglobata mensile"
    }))
  )
);


/**
 * HV17 GPG seniority step: six triennial steps, table effective 01/02/2014.
 * Values are the monthly value of ONE step, not the employee's total.
 * Source: Filcams CGIL contract summary; also confirmed by FISASCAT CISL.
 */
export const HV17_GPG_SENIORITY_STEP_TABLE = Object.freeze({
  effectiveFrom: "2014-02-01",
  effectiveTo: null,
  maxSteps: 6,
  sourceType: "collective_agreement",
  source: "Filcams CGIL / FISASCAT CISL, CCNL Vigilanza Privata HV17",
  amountCentsByLevel: Object.freeze({
    Q: 3130,
    "1": 2612,
    "2": 2383,
    "3": 2246,
    "4": 2113,
    "5": 2052,
    "6": 1966
  })
});

/**
 * Calculates only the contractual value of the number of steps explicitly
 * supplied for this employee. It never guesses seniority from age or hire date.
 */
export function calculateHv17GpgSenioritySteps({ level, steps, date } = {}) {
  if (!validDate(date)) throw new TypeError("date must be a real ISO date");
  const key = String(level ?? "").trim();
  const amountPerStepCents = HV17_GPG_SENIORITY_STEP_TABLE.amountCentsByLevel[key];
  if (!Number.isSafeInteger(amountPerStepCents)) {
    throw new TypeError("level must be Q or 1 through 6");
  }
  if (!Number.isInteger(steps) || steps < 0 || steps > HV17_GPG_SENIORITY_STEP_TABLE.maxSteps) {
    throw new RangeError("steps must be an integer from 0 to 6");
  }
  return Object.freeze({
    ccnl: "HV17",
    section: "gpg",
    level: key,
    date,
    steps,
    amountPerStepCents,
    totalMonthlyCents: amountPerStepCents * steps,
    unit: "EUR_PER_MONTH",
    status: "source_verified",
    employeeCountSource: "not_inferred",
    evidence: HV17_GPG_SENIORITY_STEP_TABLE.source
  });
}


/**
 * Additional HV17 GPG E.D.R. of EUR 30/month is conditional:
 * employers regularly paying the supplementary health fund do not pay it.
 * This is distinct from the confederal EDR already included in consolidated pay.
 * Unknown employer contribution status must remain pending, never assumed.
 */
export function resolveHv17GpgAdditionalEdr({ date, fasivContributionStatus } = {}) {
  if (!validDate(date)) throw new TypeError("date must be a real ISO date");
  if (date < "2023-06-01" || date > "2026-12-31") {
    return { status: "outside_reference_period", amountCents: null, applies: null };
  }
  if (![true, false, "unknown"].includes(fasivContributionStatus)) {
    throw new TypeError("fasivContributionStatus must be true, false or unknown");
  }
  if (fasivContributionStatus === "unknown") {
    return {
      code: "additional_edr_fasiv_conditional",
      amountCents: null,
      unit: "EUR_PER_MONTH",
      status: "pending_company_verification",
      applies: null,
      evidence: "Verificare i versamenti aziendali al Fondo di assistenza sanitaria integrativa."
    };
  }
  return {
    code: "additional_edr_fasiv_conditional",
    amountCents: fasivContributionStatus ? 0 : 3000,
    unit: "EUR_PER_MONTH",
    status: "source_verified_condition_applied",
    applies: !fasivContributionStatus,
    evidence: fasivContributionStatus
      ? "EDR aggiuntivo non dovuto: azienda in regola con i versamenti al Fondo di assistenza sanitaria integrativa."
      : "EDR aggiuntivo di €30/mese dovuto: azienda non in regola con i versamenti al Fondo di assistenza sanitaria integrativa."
  };
}

/**
 * HV17 Art. 3(2): if the employer omits the bilateral contributions,
 * a non-absorbable monthly pay element equal to 0.30% of base pay +
 * contingency is due. The base must be supplied as separate verified
 * components: consolidated pay must never be used as a substitute.
 * Unknown employer payment status or missing bases remains pending.
 * Source: Filcams CGIL, CCNL 30/05/2023, Art. 3(1)-(2).
 */
export function resolveHv17GpgBilateralAdditionalElement({
  date,
  bilateralContributionStatus,
  basePayCents,
  contingencyCents
} = {}) {
  if (!validDate(date)) throw new TypeError("date must be a real ISO date");
  if (date < "2023-06-01" || date > "2026-12-31") {
    return { status: "outside_reference_period", amountCents: null, applies: null };
  }
  if (![true, false, "unknown"].includes(bilateralContributionStatus)) {
    throw new TypeError("bilateralContributionStatus must be true, false or unknown");
  }
  if (bilateralContributionStatus === "unknown") {
    return {
      code: "bilateral_additional_element_0_30_percent",
      amountCents: null,
      unit: "EUR_PER_MONTH",
      status: "pending_company_verification",
      applies: null,
      evidence: "Verificare i versamenti aziendali all'Ente Bilaterale."
    };
  }
  if (bilateralContributionStatus === true) {
    return {
      code: "bilateral_additional_element_0_30_percent",
      amountCents: 0,
      unit: "EUR_PER_MONTH",
      status: "source_verified_condition_applied",
      applies: false,
      evidence: "Elemento aggiuntivo non dovuto: contributi bilaterali regolarmente versati."
    };
  }
  if (!Number.isSafeInteger(basePayCents) || basePayCents < 0 ||
      !Number.isSafeInteger(contingencyCents) || contingencyCents < 0) {
    return {
      code: "bilateral_additional_element_0_30_percent",
      amountCents: null,
      unit: "EUR_PER_MONTH",
      status: "pending_salary_basis_verification",
      applies: null,
      evidence: "Servono paga base e contingenza separate e verificate; la paga conglobata non è una base sostitutiva."
    };
  }
  const calculationBaseCents = basePayCents + contingencyCents;
  return {
    code: "bilateral_additional_element_0_30_percent",
    amountCents: Math.round(calculationBaseCents * 0.003),
    calculationBaseCents,
    rateBasisPoints: 30,
    unit: "EUR_PER_MONTH",
    status: "source_verified_condition_applied",
    applies: true,
    nonAbsorbable: true,
    includedInActualPay: true,
    evidence: "CCNL HV17, Art. 3(2): 0,30% di paga base e contingenza per ogni mensilità, incluse le mensilità supplementari."
  };
}

export function resolveSalaryReference({ ccnl = "HV17", section, level, date } = {}, components = []) {
  if (ccnl !== "HV17") throw new TypeError("ccnl must be HV17");
  if (!SECTIONS.includes(section)) throw new TypeError("section must be gpg, security or portierato");
  if (!String(level || "").trim()) throw new TypeError("level is required");
  if (!validDate(date)) throw new TypeError("date must be a real ISO date");
  const matches = components.filter(item =>
    validateSalaryComponent(item).length === 0 &&
    item.ccnl === ccnl &&
    item.section === section &&
    item.level === String(level).trim() &&
    item.effectiveFrom <= date &&
    (!item.effectiveTo || item.effectiveTo >= date)
  );
  const latestByCode = new Map();
  for (const item of matches) {
    const current = latestByCode.get(item.code);
    if (!current || item.effectiveFrom > current.effectiveFrom) latestByCode.set(item.code, item);
  }
  const currentVersions = [...latestByCode.values()];
  const selected = currentVersions.filter(item => item.status !== "pending_verification");
  const pending = currentVersions.filter(item => item.status === "pending_verification");
  const base = selected.find(item => item.code === "base_pay");
  const totalCents = selected.reduce((sum, item) => sum + item.amountCents, 0);
  return {
    ccnl, section, level: String(level).trim(), date,
    components: selected,
    pendingComponents: pending,
    basePayCents: base ? base.amountCents : null,
    fixedMonthlyCents: selected.length ? totalCents : null,
    status: !base ? "incomplete" : pending.length ? "partial" : "complete",
    canUseAsEstimate: !!base,
    canClaimContractualMinimum: !!base && base.status === "source_verified" && base.sourceType === "collective_agreement"
  };
}
