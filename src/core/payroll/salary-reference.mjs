/**
 * Versioned salary-component reference for the phase-2 payroll engine.
 * No employee-specific amounts or collective-agreement tables are embedded here.
 * Values must enter through an identified, dated source.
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
