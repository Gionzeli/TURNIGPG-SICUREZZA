import { segmentShiftTime } from "./shift-premium-engine.mjs";

const WORKED_TYPES = new Set(["turno", "turno_riposo", "riposo_lavorato", "riposo_compensativo_lavorato"]);

function isWorkedShift(shift) {
  const type = String(shift?.type || "turno").toLowerCase();
  return WORKED_TYPES.has(type) || (shift?.rest_worked === true && ["weekly_rest", "compensatory_rest"].includes(shift?.rest_role));
}

/**
 * Analyzes daily overtime candidates only when the HV17 6+1+1 system is
 * explicitly selected. This is not a payroll entitlement calculation:
 * authorization, exceptions, time-bank treatment and company agreements
 * must still be checked before payment.
 */
export function analyzeHv17SixPlusOnePlusOne({
  shifts = [],
  scheduleSystem,
  authorizedOvertimeDates = [],
  dailyContractMinutes = null
} = {}) {
  if (scheduleSystem !== "6+1+1") {
    return { status: "not_applicable", days: [], totalCandidateMinutes: 0 };
  }
  if (!Array.isArray(shifts)) throw new TypeError("shifts must be an array");
  const authorized = new Set(authorizedOvertimeDates);
  const hasVerifiedDailyLimit = Number.isSafeInteger(dailyContractMinutes) && dailyContractMinutes > 0 && dailyContractMinutes <= 24 * 60;
  const daily = new Map();
  for (const shift of shifts) {
    if (!shift || !shift.date || !shift.start_time || !shift.end_time || !isWorkedShift(shift)) continue;
    const segments = segmentShiftTime(shift);
    const minutes = segments.reduce((sum, segment) => sum + segment.minutes, 0);
    daily.set(shift.date, (daily.get(shift.date) || 0) + minutes);
  }
  const days = [...daily.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([date, workedMinutes]) => {
    const candidateMinutes = hasVerifiedDailyLimit ? Math.max(0, workedMinutes - dailyContractMinutes) : null;
    return {
      date,
      workedMinutes,
      normalLimitMinutes: hasVerifiedDailyLimit ? dailyContractMinutes : null,
      candidateMinutes,
      authorization: candidateMinutes === null || candidateMinutes === 0 ? "not_determined" : authorized.has(date) ? "recorded" : "not_confirmed",
      status: candidateMinutes === null ? "awaiting_verified_daily_limit" : candidateMinutes === 0 ? "within_daily_limit" : authorized.has(date) ? "candidate_authorized" : "candidate_requires_authorization"
    };
  });
  return {
    status: hasVerifiedDailyLimit ? "analysis_only" : "awaiting_verified_daily_parameters",
    scheduleSystem,
    dailyLimitMinutes: hasVerifiedDailyLimit ? dailyContractMinutes : null,
    totalWorkedMinutes: days.reduce((sum, day) => sum + day.workedMinutes, 0),
    totalCandidateMinutes: hasVerifiedDailyLimit ? days.reduce((sum, day) => sum + day.candidateMinutes, 0) : null,
    days,
    note: hasVerifiedDailyLimit
      ? "Candidati orari calcolati soltanto rispetto al limite giornaliero esplicitamente verificato. Restano da verificare autorizzazione, recuperi e accordi."
      : "Nessun candidato di straordinario viene calcolato: manca un limite giornaliero contrattuale/aziendale verificato. Il ciclo 6+1+1 da solo non autorizza a sottrarre 7 ore e 15 minuti da ogni giornata."
  };
}
