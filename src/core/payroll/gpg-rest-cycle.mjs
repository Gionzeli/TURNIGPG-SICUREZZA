/**
 * Classificazione dei giorni nel ciclo GPG.
 * Le causali esplicite del PDF hanno sempre precedenza. Per la sola causale
 * generica "riposo", la distinzione riposo/smonto usa il turno del giorno
 * precedente: dopo mattina = riposo, dopo notte = smonto. Se i dati sono
 * incompleti o ambigui la classificazione resta neutra.
 */
const ISO = /^\d{4}-\d{2}-\d{2}$/;
function validDate(value) {
  if (!ISO.test(String(value || ""))) return false;
  const d = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}
function previousDate(value) {
  const d = new Date(value + "T00:00:00.000Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
function interval(shift) {
  const start = String(shift.start_time || "");
  const end = String(shift.end_time || "");
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return null;
  const startMinutes = Number(start.slice(0,2))*60 + Number(start.slice(3));
  const rawEnd = Number(end.slice(0,2))*60 + Number(end.slice(3));
  if (startMinutes > 1439 || rawEnd > 1439 || startMinutes === rawEnd) return null;
  return { start: startMinutes, end: rawEnd <= startMinutes ? rawEnd + 1440 : rawEnd };
}

function kindsForDate(shifts) {
  const intervals = shifts.map(interval).filter(Boolean).sort((a,b)=>a.start-b.start);
  const blocks = [];
  for (const item of intervals) {
    const last = blocks[blocks.length - 1];
    if (last && last.end === item.start) last.end = item.end;
    else blocks.push({ ...item });
  }
  const kinds = new Set();
  for (const block of blocks) {
    const { start, end } = block;
    if (end > 1440 || start >= 22*60 || (start < 6*60 && end <= 6*60)) kinds.add("night");
    else if (start >= 6*60 && end <= 22*60) kinds.add("day");
  }
  return kinds;
}

export function classifyGpgRestDays(shifts = [], { confirmedWorkedRestDates = [], confirmedWeeklyRestDates = [], confirmedCompensatoryRestDates = [] } = {}) {
  if (!Array.isArray(shifts)) throw new TypeError("shifts must be an array");
  if (!Array.isArray(confirmedWorkedRestDates)) throw new TypeError("confirmedWorkedRestDates must be an array");
  if (!Array.isArray(confirmedWeeklyRestDates)) throw new TypeError("confirmedWeeklyRestDates must be an array");
  if (!Array.isArray(confirmedCompensatoryRestDates)) throw new TypeError("confirmedCompensatoryRestDates must be an array");
  const confirmedDates = new Set(confirmedWorkedRestDates.filter(validDate));
  const confirmedWeeklyDates = new Set(confirmedWeeklyRestDates.filter(validDate));
  const confirmedCompensatoryDates = new Set(confirmedCompensatoryRestDates.filter(validDate));
  const byDate = new Map();
  for (const shift of shifts) {
    if (!shift || !validDate(shift.date)) continue;
    const rows = byDate.get(shift.date) || [];
    rows.push(shift);
    byDate.set(shift.date, rows);
  }
  const priorKinds = new Map([...byDate].map(([date, rows]) => [date, kindsForDate(rows)]));

  return shifts.map(shift => {
    if (!shift || !validDate(shift.date)) return { ...shift };
    const type = String(shift.type || "").trim().toLowerCase();
    const hasWorkedRestEvidence = shift.rest_worked === true || shift.is_rest_not_enjoyed === true;
    const validRestRoles = new Set(["weekly_rest", "compensatory_rest", "smonto", "rest_unspecified"]);
    // Explicit, date-specific worker confirmation can resolve a generic roster row.
    // Preserve the original source type and distinguish weekly from compensatory rest.
    if (type === "turno" && confirmedCompensatoryDates.has(shift.date)) {
      return { ...shift, rest_role: "compensatory_rest", rest_worked: hasWorkedRestEvidence || Boolean(interval(shift)), cycle_basis: "user_confirmed" };
    }
    if (type === "turno" && confirmedWeeklyDates.has(shift.date)) {
      return { ...shift, rest_role: "weekly_rest", rest_worked: hasWorkedRestEvidence || Boolean(interval(shift)), cycle_basis: "user_confirmed" };
    }
    if (type === "turno" && confirmedDates.has(shift.date)) {
      return { ...shift, rest_role: validRestRoles.has(shift.rest_role) ? shift.rest_role : "rest_unspecified", rest_worked: true, cycle_basis: "user_confirmed" };
    }
    // Preserve the original "turno" type while carrying explicit worked-rest evidence.
    // If the role is not documented, keep it unspecified instead of inventing one.
    if (type === "turno" && (hasWorkedRestEvidence || validRestRoles.has(shift.rest_role))) {
      return { ...shift, rest_role: validRestRoles.has(shift.rest_role) ? shift.rest_role : "rest_unspecified", rest_worked: hasWorkedRestEvidence, cycle_basis: shift.cycle_basis || (hasWorkedRestEvidence ? "user_confirmed" : "unresolved_role") };
    }
    if (["explicit_pdf", "user_confirmed"].includes(shift.cycle_basis) && shift.rest_role) {
      return { ...shift, rest_worked: Boolean(shift.rest_worked === true || shift.is_rest_not_enjoyed === true || type === "turno_riposo" || type.endsWith("_lavorato")) };
    }
    if (type === "riposo") {
      // Generic PDF rest causals are resolved from the previous shift:
      // after a day shift = weekly rest; after a night shift = smonto.
      // Explicit compensatory-rest and smonto causals are handled separately.
      if (shift.rest_role && shift.rest_role !== "rest_unspecified") {
        return { ...shift, rest_worked: shift.rest_worked === true || shift.is_rest_not_enjoyed === true };
      }
      const previousKinds = priorKinds.get(previousDate(shift.date));
      const inferred = previousKinds?.size === 1 ? [...previousKinds][0] : null;
      const restRole = inferred === "day" ? "weekly_rest" : inferred === "night" ? "smonto" : "rest_unspecified";
      return {
        ...shift,
        rest_role: restRole,
        rest_worked: shift.rest_worked === true || shift.is_rest_not_enjoyed === true,
        cycle_basis: inferred ? "inferred_previous_shift" : "unresolved_previous_shift"
      };
    }
    if (type === "riposo_compensativo") {
      return { ...shift, rest_role: "compensatory_rest", rest_worked: shift.rest_worked === true || shift.is_rest_not_enjoyed === true, cycle_basis: "explicit_pdf" };
    }
    if (type === "smonto") {
      return { ...shift, rest_role: "smonto", rest_worked: false, cycle_basis: "explicit_pdf" };
    }
    if (["riposo_lavorato", "turno_riposo"].includes(type)) {
      return { ...shift, rest_role: "weekly_rest", rest_worked: true, cycle_basis: shift.cycle_basis || "explicit_pdf" };
    }
    if (type === "riposo_compensativo_lavorato") {
      return { ...shift, rest_role: "compensatory_rest", rest_worked: true, cycle_basis: shift.cycle_basis || "explicit_pdf" };
    }
    return { ...shift };
  });
}
