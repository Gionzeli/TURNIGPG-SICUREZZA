/**
 * Conservative calculation of fixed HV17 GPG allowances.
 * It only uses explicit is_piantonato flags and clock-time segmentation.
 * It does not infer a post type from its name or calculate percentage premiums.
 */
import { summarizeShiftTime, segmentShiftTime } from "./shift-premium-engine.mjs";
import { getHv17GpgEconomicRules } from "./hv17-gpg-economic-rules.mjs";

const roundCents = value => Math.round((value + Number.EPSILON) * 100);

export function calculateHv17GpgFixedAllowances({ shifts = [], competenceDate, holidays = [] } = {}) {
  if (!Array.isArray(shifts)) throw new TypeError("shifts must be an array");
  const rules = getHv17GpgEconomicRules({ date: competenceDate });
  const rule = code => rules.find(item => item.code === code);
  const sundayRule = rule("sunday_allowance");
  const nightRule = rule("night_allowance_fixed");
  const roadNightRule = rule("night_allowance_road");
  const riskRule = rule("risk_allowance_fixed_day");
  const competenceMonth = String(competenceDate).slice(0, 7);
  const eligible = shifts.filter(shift =>
    shift && shift.type !== "riposo" && shift.type !== "riposo_compensativo" &&
    shift.type !== "ferie" && shift.type !== "permesso" &&
    shift.start_time && shift.end_time
  );
  const byServiceDate = new Map();
  const sundayMinutes = new Map();
  const pending = [];
  for (const shift of eligible) {
    const date = shift.date;
    // Attribute Sunday hours to the calendar date of each segment, not the
    // service start date. Include a prior-month service that crosses into this month.
    for (const segment of segmentShiftTime(shift, { holidays })) {
      if (segment.sunday && segment.calendarDate.startsWith(competenceMonth)) {
        sundayMinutes.set(segment.calendarDate, (sundayMinutes.get(segment.calendarDate) || 0) + segment.minutes);
      }
    }
    // Per-service fixed allowances belong to the service-start month.
    if (!String(date).startsWith(competenceMonth)) continue;
    const summary = summarizeShiftTime(shift, { holidays });
    const day = byServiceDate.get(date) || { nightMinutes: 0, dayMinutes: 0, explicitlyFixedPost: false, post: shift.post || "" };
    day.nightMinutes += summary.nightMinutes;
    day.dayMinutes += summary.totalMinutes - summary.nightMinutes;
    day.explicitlyFixedPost ||= shift.is_piantonato === true;
    day.explicitlyRoadTransport ||= shift.is_road_transport === true;
    byServiceDate.set(date, day);
    if (!shift.is_piantonato && shift.is_road_transport !== true) {
      if (summary.nightMinutes) pending.push({ date, code: "night_allowance_fixed", minutes: summary.nightMinutes, status: "post_type_not_confirmed", post: shift.post || "" });
    }
  }

  const items = [];
  let totalCents = 0;
  for (const [date, minutes] of sundayMinutes) {
    const amountCents = roundCents((minutes / 60) * sundayRule.amount);
    items.push({ date, code: "sunday_allowance", label: sundayRule.label, minutes, rate: sundayRule.amount, amountCents, status: "calculated", ruleId: sundayRule.id, evidence: "Ore attribuite alla domenica effettiva di calendario, anche se il turno è iniziato il giorno precedente." });
    totalCents += amountCents;
  }
  for (const [date, day] of byServiceDate) {
    if (day.nightMinutes > 0 && day.explicitlyRoadTransport) {
      const amountCents = roundCents(roadNightRule.amount);
      items.push({ date, code: "night_allowance_road", label: roadNightRule.label, minutes: day.nightMinutes, amountCents, status: "calculated", ruleId: roadNightRule.id, evidence: "Flag trasporto/scorta valori o zona stradale esplicitamente registrato; una quota per giornata di servizio." });
      totalCents += amountCents;
      continue;
    }
    if (!day.explicitlyFixedPost) continue;
    if (day.nightMinutes > 0) {
      const amountCents = roundCents(nightRule.amount);
      items.push({ date, code: "night_allowance_fixed", label: nightRule.label, minutes: day.nightMinutes, amountCents, status: "calculated", ruleId: nightRule.id, evidence: "Flag piantonamento fisso esplicitamente registrato; una quota per giornata di servizio." });
      totalCents += amountCents;
    } else if (day.dayMinutes > 0) {
      const amountCents = roundCents(riskRule.amount);
      items.push({ date, code: "risk_allowance_fixed_day", label: riskRule.label, minutes: day.dayMinutes, amountCents, status: "calculated", ruleId: riskRule.id, evidence: "Flag piantonamento fisso esplicitamente registrato; servizio diurno senza fascia notturna." });
      totalCents += amountCents;
    }
  }
  return {
    status: pending.length ? (items.length ? "partial" : "pending_verification") : "calculated",
    items: items.sort((a,b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code)),
    pending: pending.sort((a,b) => a.date.localeCompare(b.date)),
    totalCents,
    total: Number((totalCents / 100).toFixed(2)),
    note: "Calcolo limitato alle indennità fisse GPG e alle ore domenicali. Nessuna maggiorazione percentuale o indennità di altro tipo è stata dedotta."
  };
}
