/**
 * Ricostruzione deterministica del ciclo GPG 6+1+1.
 * Conta sei giornate effettivamente lavorate, poi il riposo settimanale
 * (anche se lavorato), quindi il riposo compensativo. Il conteggio riparte
 * dopo il compensativo; smonto e riposi non diventano giornate lavorative.
 */
const ISO = /^\d{4}-\d{2}-\d{2}$/;
function validDate(value) {
  if (!ISO.test(String(value || ""))) return false;
  const d = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}
const WORKED = new Set(["turno", "turno_riposo", "riposo_lavorato", "riposo_compensativo_lavorato"]);
function worked(item) {
  const type = String(item?.type || "turno").toLowerCase();
  const role = String(item?.rest_role || "").toLowerCase();
  const explicitWorked = item?.rest_worked === true || item?.is_rest_not_enjoyed === true;
  if (role === "weekly_rest" || role === "compensatory_rest") {
    return explicitWorked || ["riposo_lavorato", "turno_riposo", "riposo_compensativo_lavorato"].includes(type);
  }
  if (role === "smonto") return false;
  return WORKED.has(type) || explicitWorked;
}
export function analyzeGpgSixPlusOnePlusOne(shifts = []) {
  if (!Array.isArray(shifts)) throw new TypeError("shifts must be an array");
  const byDate = new Map();
  for (const item of shifts) {
    if (!item || !validDate(item.date)) continue;
    const rows = byDate.get(item.date) || [];
    rows.push(item);
    byDate.set(item.date, rows);
  }
  const days = [...byDate.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([date, rows]) => {
    const roles = new Set(rows.map(x => x.rest_role).filter(Boolean));
    const role = roles.size === 1 ? [...roles][0] : roles.size > 1 ? "conflict" : null;
    return { date, rows, role, hasWork: rows.some(worked) };
  });
  const cycles = [];
  let workRun = [];
  let pendingWeekly = null;
  let previousCompensatory = null;
  for (const day of days) {
    if (day.role === "conflict" || day.role === "rest_unspecified") {
      workRun.push({ ...day, ambiguous: true });
      continue;
    }
    if (day.role === "weekly_rest") {
      const validWorkRun = workRun.filter(item => !item.ambiguous);
      const reasons = [];
      if (validWorkRun.length !== 6) reasons.push("numero_giornate_lavorative_precedenti_diverso_da_sei");
      if (workRun.some(item => item.ambiguous)) reasons.push("giornate_precedenti_ambigue");
      const record = {
        startDate: validWorkRun[0]?.date || null,
        workedDates: validWorkRun.map(item => item.date),
        seventhDate: day.date,
        seventhRole: "weekly_rest",
        seventhWorked: day.hasWork,
        eighthDate: null,
        eighthRole: null,
        eighthWorked: false,
        status: reasons.length ? "cycle_needs_review" : "cycle_waiting_compensatory",
        reasons
      };
      cycles.push(record);
      pendingWeekly = record;
      workRun = [];
      previousCompensatory = null;
      continue;
    }
    if (day.role === "compensatory_rest") {
      if (pendingWeekly) {
        pendingWeekly.eighthDate = day.date;
        pendingWeekly.eighthRole = "compensatory_rest";
        pendingWeekly.eighthWorked = day.hasWork;
        if (pendingWeekly.status === "cycle_waiting_compensatory") pendingWeekly.status = "cycle_confirmed";
        pendingWeekly = null;
      }
      previousCompensatory = day.date;
      workRun = [];
      continue;
    }
    if (day.role === "smonto") {
      // Smonto is neither a worked day in the six nor the weekly-rest premium day.
      continue;
    }
    if (day.hasWork) {
      workRun.push(day);
      if (previousCompensatory && workRun.length === 1) {
        // The next ordinary workday starts a fresh 6+1+1 count.
      }
    }
  }
  if (pendingWeekly) {
    pendingWeekly.reasons.push("riposo_compensativo_successivo_non_trovato");
    pendingWeekly.status = "cycle_needs_review";
  }
  const ambiguousDates = days.filter(day => day.role === "conflict" || day.role === "rest_unspecified").map(day => day.date);
  const confirmed = cycles.filter(item => item.status === "cycle_confirmed");
  const needsReview = cycles.some(item => item.status !== "cycle_confirmed");
  return {
    status: !cycles.length ? "insufficient_sequence" : needsReview ? "review" : "confirmed",
    cycles,
    ambiguousDates,
    summary: "Il ciclo conta sei giornate effettivamente lavorate; il settimo giorno è il riposo settimanale anche se lavorato; l'ottavo è il riposo compensativo. Dopo il compensativo il conteggio riparte da zero. Smonto e riposo compensativo non vengono conteggiati tra le sei giornate."
  };
}
