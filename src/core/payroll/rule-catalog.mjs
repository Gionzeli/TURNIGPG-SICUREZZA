/**
 * Isolated, versioned payroll rule catalog.
 * This module is deliberately not wired into the protected legacy readers/UI.
 */

export const RULE_CATALOG_VERSION = 1;

export const PAYROLL_RULES = Object.freeze([
  Object.freeze({
    id: "GPG-MEAL-VOUCHER-529",
    domain: "benefit",
    section: "gpg",
    code: "meal_voucher",
    label: "Buono pasto per giornata di servizio su postazione",
    amount: 5.29,
    unit: "EUR_PER_SERVICE_DATE",
    status: "user_confirmed",
    effectiveFrom: "2026-09-01",
    effectiveTo: null,
    eligibility: Object.freeze({
      requiresEffectiveWork: true,
      requiresWorkstation: true,
      includesWeeklyRestWorked: true,
      includesCompensatoryRestWorked: true,
      excludesSecurityServices: true,
      excludesPortierato: true,
      maxPerServiceDate: 1
    }),
    evidence: Object.freeze([
      "Indicazione esplicita dell'utente",
      "Cedolino Securpol settembre 2026: 13 giornate x EUR 5,29 = EUR 68,77"
    ]),
    legalStatus: "Da verificare su accordo/discipline applicabili; non presentare come parere legale"
  }),
  ...["gpg", "security", "portierato"].flatMap(section =>
    ["overtime", "night", "sunday", "holiday", "sixth_day", "worked_rest"].map(code => Object.freeze({
      id: `HV17-${section.toUpperCase()}-${code.toUpperCase()}-PENDING`,
      domain: "compensation",
      section,
      code,
      label: ({
        overtime: "Maggiorazione straordinario",
        night: "Trattamento lavoro notturno",
        sunday: "Trattamento lavoro domenicale",
        holiday: "Trattamento lavoro festivo",
        sixth_day: "Indennità / trattamento sesto giorno",
        worked_rest: "Trattamento riposo settimanale o compensativo lavorato"
      })[code],
      amount: null,
      unit: "PERCENT",
      status: "pending_verification",
      effectiveFrom: null,
      effectiveTo: null,
      conditions: ({
        overtime: ["verificare sistema orario applicato (artt. 75-77)", "verificare superamento del limite contrattuale", "verificare autorizzazione aziendale (art. 79)"],
        night: ["distinguere ciclo continuo ordinario (art. 75)", "verificare eventuale indennità specifica (art. 108)", "fascia 22:00-06:00 da verificare sul profilo applicabile"],
        sunday: ["distinguere ciclo continuo ordinario (art. 75)", "verificare eventuale indennità specifica (art. 108)"],
        holiday: ["verificare festività e trattamento previsto dal CCNL vigente"],
        sixth_day: ["richiede classificazione del sistema di orario e del giorno effettivamente lavorato"],
        worked_rest: ["distinguere riposo settimanale, smonto e compensativo", "verificare recupero e trattamento economico applicabile"]
      })[code],
      sourceReferences: ["CCNL CNEL HV17", code === "overtime" ? "art. 79" : code === "night" || code === "sunday" ? "artt. 75 e 108" : code === "sixth_day" || code === "worked_rest" ? "artt. 73, 75, 77" : "art. 88 e disciplina del lavoro festivo"],
      evidence: Object.freeze([]),
      legalStatus: "Non calcolare finché non è verificato il testo coordinato vigente, il sistema di orario e l'eventuale accordo aziendale"
    }))
  )
]);

function validIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function validateRule(rule) {
  const errors = [];
  if (!rule || typeof rule !== "object") return ["rule must be an object"];
  if (!rule.id || typeof rule.id !== "string") errors.push("id is required");
  if (!["gpg", "security", "portierato"].includes(rule.section)) errors.push("section is invalid");
  if (!["user_confirmed", "source_verified", "pending_verification"].includes(rule.status)) errors.push("status is invalid");
  if (rule.status === "pending_verification" && rule.amount !== null) errors.push("pending rules must not expose an applicable amount");
  if (rule.status !== "pending_verification" && (!Number.isFinite(rule.amount) || rule.amount < 0)) errors.push("verified/user-confirmed rules require a non-negative amount");
  if (rule.effectiveFrom !== null && rule.effectiveFrom !== undefined && !validIsoDate(rule.effectiveFrom)) errors.push("effectiveFrom must be a real ISO date");
  if (rule.effectiveTo !== null && rule.effectiveTo !== undefined && !validIsoDate(rule.effectiveTo)) errors.push("effectiveTo must be a real ISO date");
  if (rule.effectiveFrom && rule.effectiveTo && rule.effectiveTo < rule.effectiveFrom) errors.push("effectiveTo precedes effectiveFrom");
  return errors;
}

export function findApplicableRules({ section, date, code } = {}, rules = PAYROLL_RULES) {
  if (!["gpg", "security", "portierato"].includes(section)) throw new TypeError("section must be gpg, security or portierato");
  if (!validIsoDate(date)) throw new TypeError("date must be a real ISO date (YYYY-MM-DD)");
  return rules.filter(rule => {
    if (validateRule(rule).length) return false;
    if (rule.section !== section || (code && rule.code !== code)) return false;
    if (rule.status === "pending_verification") return false;
    if (rule.effectiveFrom && date < rule.effectiveFrom) return false;
    if (rule.effectiveTo && date > rule.effectiveTo) return false;
    return true;
  });
}

export function calculateMealVouchers({ section, serviceDates = [] } = {}) {
  if (section !== "gpg") return { count: 0, unitAmount: 0, total: 0, dates: [] };
  const dates = [...new Set(serviceDates.filter(validIsoDate))].sort();
  const rule = PAYROLL_RULES.find(item => item.id === "GPG-MEAL-VOUCHER-529");
  const eligibleDates = dates.filter(date => findApplicableRules({ section, date, code: "meal_voucher" }).length > 0);
  return {
    count: eligibleDates.length,
    unitAmount: rule.amount,
    total: Number((eligibleDates.length * rule.amount).toFixed(2)),
    dates: eligibleDates
  };
}


/** Derive eligible voucher dates from actual service records. Paid leave is not on-post work. */
export function eligibleMealVoucherDates({ section, shifts = [] } = {}) {
  if (section !== "gpg" || !Array.isArray(shifts)) return [];
  // Le giornate di riposo/compensativo lavorate sono ammesse solo
  // quando il parser le identifica come servizio effettivo con ore e postazione.
  // "smonto", riposo non lavorato, ferie e permessi restano esclusi.
  const eligibleTypes = new Set([
    "turno",
    "turno_riposo",
    "riposo_lavorato",
    "riposo_compensativo_lavorato"
  ]);
  const eligible = shifts.filter(shift => shift && validIsoDate(shift.date) &&
    (eligibleTypes.has(String(shift.type || "").toLowerCase()) ||
      (shift.rest_worked === true && ["weekly_rest", "compensatory_rest"].includes(shift.rest_role))) &&
    Number(shift.hours) > 0 &&
    String(shift.post || "").trim().length > 0);
  return [...new Set(eligible.map(shift => shift.date))].sort();
}

export function calculateMealVouchersFromShifts({ section, shifts = [] } = {}) {
  return calculateMealVouchers({ section, serviceDates: eligibleMealVoucherDates({ section, shifts }) });
}
