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
function shiftKind(shift) {
  const start = String(shift.start_time || "");
  const end = String(shift.end_time || "");
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return null;
  const startMinutes = Number(start.slice(0,2))*60 + Number(start.slice(3));
  const endMinutes = Number(end.slice(0,2))*60 + Number(end.slice(3));
  if (startMinutes > 1439 || endMinutes > 1439) return null;
  if (endMinutes <= startMinutes || startMinutes >= 22*60 || endMinutes <= 6*60) return "night";
  if (startMinutes >= 6*60 && endMinutes <= 22*60) return "day";
  return null;
}

export function classifyGpgRestDays(shifts = []) {
  if (!Array.isArray(shifts)) throw new TypeError("shifts must be an array");
  const priorKinds = new Map();
  for (const shift of shifts) {
    if (!shift || !validDate(shift.date) || !shift.start_time || !shift.end_time) continue;
    const kind = shiftKind(shift);
    if (!kind) continue;
    const kinds = priorKinds.get(shift.date) || new Set();
    kinds.add(kind);
    priorKinds.set(shift.date, kinds);
  }

  return shifts.map(shift => {
    if (!shift || !validDate(shift.date)) return { ...shift };
    const type = String(shift.type || "").trim().toLowerCase();
    if (["explicit_pdf", "user_confirmed"].includes(shift.cycle_basis) && shift.rest_role) {
      return { ...shift, rest_worked: Boolean(shift.rest_worked || type === "turno_riposo" || type.endsWith("_lavorato")) };
    }
    if (type === "riposo") {
      // Generic PDF rest causals are resolved from the previous shift:
      // after a day shift = weekly rest; after a night shift = smonto.
      // Explicit compensatory-rest and smonto causals are handled separately.
      if (shift.rest_role && shift.rest_role !== "rest_unspecified") {
        return { ...shift, rest_worked: false };
      }
      const previousKinds = priorKinds.get(previousDate(shift.date));
      const inferred = previousKinds?.size === 1 ? [...previousKinds][0] : null;
      const restRole = inferred === "day" ? "weekly_rest" : inferred === "night" ? "smonto" : "rest_unspecified";
      return {
        ...shift,
        rest_role: restRole,
        rest_worked: false,
        cycle_basis: inferred ? "inferred_previous_shift" : "unresolved_previous_shift"
      };
    }
    if (type === "riposo_compensativo") {
      return { ...shift, rest_role: "compensatory_rest", rest_worked: false, cycle_basis: "explicit_pdf" };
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
