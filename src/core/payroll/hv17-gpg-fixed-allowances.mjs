/**
 * Conservative calculation of fixed HV17 GPG allowances.
 * It only uses explicit is_piantonato flags and clock-time segmentation.
 * It does not infer a post type from its name or calculate percentage premiums.
 */
import { summarizeShiftTime, segmentShiftTime } from "./shift-premium-engine.mjs";
import { getHv17GpgEconomicRules } from "./hv17-gpg-economic-rules.mjs";

const roundCents = value => Math.round((value + Number.EPSILON) * 100);
const WORKED_TYPES = new Set(["turno", "turno_riposo", "riposo_lavorato", "riposo_compensativo_lavorato"]);

function isWorkedShift(shift) {
  const type = String(shift?.type || "turno").toLowerCase();
  return WORKED_TYPES.has(type) || (shift?.rest_worked === true && ["weekly_rest", "compensatory_rest"].includes(shift?.rest_role));
}

export function calculateHv17GpgFixedAllowances({ shifts = [], competenceDate, holidays = [], archivedDayRiskRule = null } = {}) {
  if (!Array.isArray(shifts)) throw new TypeError("shifts must be an array");
  const rules = getHv17GpgEconomicRules({ date: competenceDate });
  const rule = code => rules.find(item => item.code === code);
  const sundayRule = rule("sunday_allowance");
  const nightRule = rule("night_allowance_fixed");
  const roadNightRule = rule("night_allowance_road");
  const riskRule = archivedDayRiskRule?.id === "HV17-INDENNITA-PIANTONAMENTO-FISSO-DIURNO-065" &&
    Number.isFinite(Number(archivedDayRiskRule?.amount?.perServiceDay))
      ? { id: archivedDayRiskRule.id, code: "risk_allowance_fixed_day", label: archivedDayRiskRule.topic,
          amount: Number(archivedDayRiskRule.amount.perServiceDay), unit: "EUR_PER_SERVICE_DATE",
          status: "source_verified", source: archivedDayRiskRule.source }
      : null;
  const roadDayRiskRule = rule("risk_allowance_road_day");
  const competenceMonth = String(competenceDate).slice(0, 7);
  const eligible = shifts.filter(shift =>
    shift && isWorkedShift(shift) &&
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
    const day = byServiceDate.get(date) || { fixedNightMinutes: 0, fixedDayMinutes: 0, roadNightMinutes: 0, roadDayMinutes: 0 };
    const dayMinutes = summary.totalMinutes - summary.nightMinutes;
    if (shift.is_road_transport === true || shift.is_bank_anti_robbery === true) {
      if (summary.nightMinutes > 0) day.roadNightMinutes += summary.nightMinutes;
      else day.roadDayMinutes += dayMinutes;
    } else if (shift.is_piantonato === true) {
      day.fixedNightMinutes += summary.nightMinutes;
      day.fixedDayMinutes += dayMinutes;
    } else if (summary.nightMinutes > 0) {
      pending.push({ date, code: "night_allowance_fixed", minutes: summary.nightMinutes, status: "post_type_not_confirmed", post: shift.post || "" });
    }
    byServiceDate.set(date, day);
  }

  const items = [];
  let totalCents = 0;
  let thirteenthOnlyCents = 0;
  for (const [date, minutes] of sundayMinutes) {
    if (!sundayRule) {
      pending.push({ date, code: "sunday_allowance", minutes, status: "rule_outside_validity", evidence: "Tariffa contrattuale non disponibile per la data di competenza; nessun importo stimato." });
      continue;
    }
    const amountCents = roundCents((minutes / 60) * sundayRule.amount);
    items.push({ date, code: "sunday_allowance", label: sundayRule.label, minutes, rate: sundayRule.amount, amountCents, status: "calculated", ruleId: sundayRule.id, evidence: "Ore attribuite alla domenica effettiva di calendario, anche se il turno è iniziato il giorno precedente." });
    totalCents += amountCents;
  }
  for (const [date, day] of byServiceDate) {
    if (day.roadNightMinutes > 0) {
      if (!roadNightRule) pending.push({ date, code: "night_allowance_road", minutes: day.roadNightMinutes, status: "rule_outside_validity", evidence: "Tariffa contrattuale non disponibile per la data di competenza." });
      else {
        const amountCents = roundCents(roadNightRule.amount);
        items.push({ date, code: "night_allowance_road", label: roadNightRule.label, minutes: day.roadNightMinutes, amountCents, status: "calculated", ruleId: roadNightRule.id, evidence: "Flag trasporto/scorta valori o zona stradale esplicitamente registrato; una quota per giornata di servizio." });
        totalCents += amountCents;
      }
    }
    if (day.roadDayMinutes > 0 && day.roadNightMinutes === 0) {
      if (!roadDayRiskRule) pending.push({ date, code: "risk_allowance_road_day", minutes: day.roadDayMinutes, status: "rule_outside_validity", evidence: "Tariffa contrattuale non disponibile per la data di competenza." });
      else {
        const amountCents = roundCents(roadDayRiskRule.amount);
        items.push({ date, code: "risk_allowance_road_day", label: roadDayRiskRule.label, minutes: day.roadDayMinutes, amountCents, status: "calculated", ruleId: roadDayRiskRule.id, evidence: "Flag esplicito zona stradale / trasporto e scorta valori / piantonamento bancario antirapina diurno; una quota per giornata di servizio." });
        totalCents += amountCents;
      }
    }
    if (day.fixedNightMinutes > 0) {
      if (!nightRule) pending.push({ date, code: "night_allowance_fixed", minutes: day.fixedNightMinutes, status: "rule_outside_validity", evidence: "Tariffa contrattuale non disponibile per la data di competenza." });
      else {
        const amountCents = roundCents(nightRule.amount);
        items.push({ date, code: "night_allowance_fixed", label: nightRule.label, minutes: day.fixedNightMinutes, amountCents, status: "calculated", ruleId: nightRule.id, evidence: "Flag piantonamento fisso esplicitamente registrato sul turno notturno; una quota per giornata di servizio." });
        totalCents += amountCents;
      }
    } else if (day.fixedDayMinutes > 0) {
      if (!riskRule) pending.push({ date, code: "risk_allowance_fixed_day", minutes: day.fixedDayMinutes, status: "rule_outside_validity", evidence: "Tariffa contrattuale non disponibile per la data di competenza." });
      else {
        const amountCents = roundCents(riskRule.amount);
        items.push({ date, code: "risk_allowance_fixed_day", label: "Quota rischio piantonamento fisso diurno · solo tredicesima", minutes: day.fixedDayMinutes, amountCents, status: "calculated", ruleId: riskRule.id, source: riskRule.source || null, evidence: "Flag piantonamento fisso esplicitamente registrato sul turno diurno; servizio diurno senza fascia notturna. Importo computabile soltanto ai fini della tredicesima: escluso dalle competenze mensili." });
        thirteenthOnlyCents += amountCents;
      }
    }
  }
  return {
    status: pending.length ? (items.length ? "partial" : "pending_verification") : "calculated",
    items: items.sort((a,b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code)),
    pending: pending.sort((a,b) => a.date.localeCompare(b.date)),
    totalCents,
    total: Number((totalCents / 100).toFixed(2)),
    thirteenthOnlyCents,
    thirteenthOnly: Number((thirteenthOnlyCents / 100).toFixed(2)),
    note: "Totale mensile: sole indennità riconoscibili come competenze del mese. La quota rischio piantonamento fisso diurno è esclusa dal totale mensile ed esposta separatamente perché computabile soltanto ai fini della tredicesima. Nessuna maggiorazione percentuale o indennità non verificata è stata dedotta."
  };
}
