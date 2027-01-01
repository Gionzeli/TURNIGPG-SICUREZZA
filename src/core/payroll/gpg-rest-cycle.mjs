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
function addDays(value, count) {
  const d = new Date(value + "T00:00:00.000Z");
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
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

  const classified = shifts.map(shift => {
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
      return { ...shift, rest_role: "weekly_rest", rest_worked: confirmedDates.has(shift.date) || hasWorkedRestEvidence || Boolean(interval(shift)), cycle_basis: "user_confirmed" };
    }
    if (type === "turno" && confirmedDates.has(shift.date)) {
      return { ...shift, rest_role: "weekly_rest", rest_worked: true, cycle_basis: "user_confirmed" };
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

  // Dopo ogni riposo compensativo, conta sei giornate di turno uniche.
  // Se il calendario contiene le due date successive come semplici "turno",
  // le classifica rispettivamente come riposo settimanale e compensativo.
  // Le causali esplicite del PDF e le conferme già assegnate hanno precedenza.
  const classifiedByDate = new Map();
  classified.forEach((shift, index) => {
    if (!shift || !validDate(shift.date)) return;
    const indexes = classifiedByDate.get(shift.date) || [];
    indexes.push(index);
    classifiedByDate.set(shift.date, indexes);
  });
  const dates = [...classifiedByDate.keys()].sort();
  const isGenericTurnoDay = date => {
    const rows = (classifiedByDate.get(date) || []).map(index => classified[index]);
    return rows.length > 0 && rows.every(row => String(row.type || "").toLowerCase() === "turno" && !row.rest_role);
  };
  const assignInferredRole = (date, role) => {
    for (const index of classifiedByDate.get(date) || []) {
      const row = classified[index];
      classified[index] = {
        ...row,
        rest_role: role,
        rest_worked: row.rest_worked === true || row.is_rest_not_enjoyed === true || Boolean(interval(row)),
        cycle_basis: "inferred_6_plus_1_plus_1"
      };
    }
  };
  // Il giorno successivo al riposo settimanale è il riposo compensativo.
  // Se il PDF ha salvato quel giorno come semplice "turno", lo riconosciamo
  // dalla posizione nel ciclo, senza alterare la causale originale.
  const weeklyAnchors = dates.filter(date =>
    (classifiedByDate.get(date) || []).some(index => classified[index].rest_role === "weekly_rest")
  );
  for (const weeklyDate of weeklyAnchors) {
    const nextDate = addDays(weeklyDate, 1);
    if (isGenericTurnoDay(nextDate)) assignInferredRole(nextDate, "compensatory_rest");
  }
  const compensatoryAnchors = dates.filter(date =>
    (classifiedByDate.get(date) || []).some(index => classified[index].rest_role === "compensatory_rest")
  );
  for (let anchorIndex = 0; anchorIndex < compensatoryAnchors.length; anchorIndex++) {
    const anchor = compensatoryAnchors[anchorIndex];
    const workDates = [];
    let weeklyDate = null;
    for (const date of dates.filter(value => value > anchor)) {
      const rows = (classifiedByDate.get(date) || []).map(index => classified[index]);
      const roles = new Set(rows.map(row => row.rest_role).filter(Boolean));
      if (roles.has("weekly_rest")) {
        if (workDates.length === 6) weeklyDate = date;
        break;
      }
      if (roles.has("compensatory_rest") || roles.has("rest_unspecified") || roles.has("conflict")) break;
      if (roles.has("smonto")) continue;
      if (rows.length && rows.every(row => String(row.type || "").toLowerCase() === "turno" && !row.rest_role)) {
        workDates.push(date);
        if (workDates.length === 6) {
          weeklyDate = addDays(date, 1);
          break;
        }
      }
    }
    if (!weeklyDate || !classifiedByDate.has(weeklyDate)) continue;
    if (isGenericTurnoDay(weeklyDate)) assignInferredRole(weeklyDate, "weekly_rest");
    const weeklyRows = (classifiedByDate.get(weeklyDate) || []).map(index => classified[index]);
    const weeklyIsRecognized = weeklyRows.some(row => row.rest_role === "weekly_rest");
    const compensatoryDate = addDays(weeklyDate, 1);
    if (weeklyIsRecognized && isGenericTurnoDay(compensatoryDate)) {
      assignInferredRole(compensatoryDate, "compensatory_rest");
      if (!compensatoryAnchors.includes(compensatoryDate)) compensatoryAnchors.push(compensatoryDate);
    }
  }
  return classified;
}
