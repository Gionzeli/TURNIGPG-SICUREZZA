import { segmentShiftTime } from "./shift-premium-engine.mjs";

const DAILY_LIMIT_MINUTES = 7 * 60 + 15;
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
  authorizedOvertimeDates = []
} = {}) {
  if (scheduleSystem !== "6+1+1") {
    return { status: "not_applicable", days: [], totalCandidateMinutes: 0 };
  }
  if (!Array.isArray(shifts)) throw new TypeError("shifts must be an array");
  const authorized = new Set(authorizedOvertimeDates);
  const daily = new Map();
  for (const shift of shifts) {
    if (!shift || !shift.date || !shift.start_time || !shift.end_time || !isWorkedShift(shift)) continue;
    const segments = segmentShiftTime(shift);
    const minutes = segments.reduce((sum, segment) => sum + segment.minutes, 0);
    daily.set(shift.date, (daily.get(shift.date) || 0) + minutes);
  }
  const days = [...daily.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([date, workedMinutes]) => {
    const candidateMinutes = Math.max(0, workedMinutes - DAILY_LIMIT_MINUTES);
    return {
      date,
      workedMinutes,
      normalLimitMinutes: DAILY_LIMIT_MINUTES,
      candidateMinutes,
      authorization: candidateMinutes === 0 ? "not_needed" : authorized.has(date) ? "recorded" : "not_confirmed",
      status: candidateMinutes === 0 ? "within_daily_limit" : authorized.has(date) ? "candidate_authorized" : "candidate_requires_authorization"
    };
  });
  return {
    status: "analysis_only",
    scheduleSystem,
    dailyLimitMinutes: DAILY_LIMIT_MINUTES,
    totalWorkedMinutes: days.reduce((sum, day) => sum + day.workedMinutes, 0),
    totalCandidateMinutes: days.reduce((sum, day) => sum + day.candidateMinutes, 0),
    days
  };
}
