// Motore deterministico per il confronto cedolino/turni.
// Non deduce valori mancanti: confronta esclusivamente ore esplicitamente riconosciute.
// Ordinarie e straordinarie restano solo valori dichiarati sul cedolino: la loro classificazione dai turni richiede regole CCNL validate.
const WORK_TYPES = new Set(["turno", "turno_riposo", "permesso_lavorato"]);
const validMonth = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value || ""));
const validDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const minutes = value => {
  const match = /^(\d{2}):(\d{2})$/.exec(String(value || ""));
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
  return Number(match[1]) * 60 + Number(match[2]);
};
const round2 = value => Math.round((value + Number.EPSILON) * 100) / 100;
const cleanIdentity = value => String(value || "").normalize("NFKC").toLocaleUpperCase("it")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function verifyPayrollAgainstShifts({ employee, payroll, shifts, toleranceHours = 0.02 } = {}) {
  const issues = [];
  if (!employee || !payroll || !Array.isArray(shifts)) {
    return { status: "review", issues: ["Dati insufficienti per il confronto."], totals: null, differences: [] };
  }
  const payrollEmployee = cleanIdentity(payroll.employee);
  const selectedEmployee = cleanIdentity(employee);
  if (!selectedEmployee || !payrollEmployee || selectedEmployee !== payrollEmployee) {
    return { status: "blocked", issues: ["Identità dipendente non coincidente: confronto bloccato."], totals: null, differences: [] };
  }
  if (!validMonth(payroll.month)) {
    return { status: "blocked", issues: ["Mese del cedolino non valido o non riconosciuto."], totals: null, differences: [] };
  }
  const monthStart = Date.parse(payroll.month + "-01T00:00:00Z");
  const [year, month] = payroll.month.split("-").map(Number);
  const monthEnd = Date.UTC(year, month, 1);
  const monthShifts = shifts.filter(item => {
    if (!validDate(item?.date)) return false;
    const start = minutes(item.start_time), end = minutes(item.end_time);
    if (start === null || end === null || start === end) return true;
    const duration = end > start ? end - start : end + 1440 - start;
    const absoluteStart = Date.parse(item.date + "T00:00:00Z") + start * 60000;
    return absoluteStart < monthEnd && absoluteStart + duration * 60000 > monthStart;
  });
  if (!monthShifts.length) {
    return { status: "review", issues: ["Nessun turno trovato nel mese del cedolino."], totals: null, differences: [] };
  }
  let workedMinutes = 0, workedRestMinutes = 0, workedPermissionMinutes = 0, nightMinutes = 0, sundayMinutes = 0, holidayMinutes = 0, holidayCoverage = false;
  const byPost = {};
  for (const shift of monthShifts) {
    if (!validDate(shift.date)) { issues.push("Turno con data non valida escluso."); continue; }
    if (!WORK_TYPES.has(shift.type)) continue;
    const start = minutes(shift.start_time), end = minutes(shift.end_time);
    if (start === null || end === null || start === end) {
      issues.push("Orario incompleto o non valido il " + shift.date + ".");
      continue;
    }
    const duration = (end > start ? end - start : end + 1440 - start);
    if (duration > 24 * 60) { issues.push("Durata non valida il " + shift.date + "."); continue; }
    const absoluteStart = Date.parse(shift.date + "T00:00:00Z") + start * 60000;
    const absoluteEnd = absoluteStart + duration * 60000;
    const clippedStart = Math.max(absoluteStart, monthStart);
    const clippedEnd = Math.min(absoluteEnd, monthEnd);
    if (clippedEnd <= clippedStart) continue;
    const clippedMinutes = (clippedEnd - clippedStart) / 60000;
    workedMinutes += clippedMinutes;
    if (shift.type === "turno_riposo") workedRestMinutes += clippedMinutes;
    if (shift.type === "permesso_lavorato") workedPermissionMinutes += clippedMinutes;
    for (let cursor = clippedStart; cursor < clippedEnd;) {
      const dayStart = Math.floor(cursor / 86400000) * 86400000;
      const segmentEnd = Math.min(clippedEnd, dayStart + 86400000);
      const date = new Date(dayStart);
      if (date.getUTCDay() === 0) sundayMinutes += (segmentEnd - cursor) / 60000;
      if (shift.is_holiday === true) { holidayCoverage = true; holidayMinutes += (segmentEnd - cursor) / 60000; }
      const earlyNightEnd = dayStart + 6 * 60 * 60000;
      const lateNightStart = dayStart + 22 * 60 * 60000;
      nightMinutes += Math.max(0, Math.min(segmentEnd, earlyNightEnd) - cursor) / 60000;
      nightMinutes += Math.max(0, segmentEnd - Math.max(cursor, lateNightStart)) / 60000;
      cursor = segmentEnd;
    }
    const post = String(shift.post || "Postazione non indicata").trim().slice(0, 120);
    byPost[post] = (byPost[post] || 0) + clippedMinutes;
  }
  const totals = {
    worked: round2(workedMinutes / 60),
    worked_rest: round2(workedRestMinutes / 60),
    worked_permission: round2(workedPermissionMinutes / 60),
    night: round2(nightMinutes / 60),
    sunday: round2(sundayMinutes / 60),
    holiday: holidayCoverage ? round2(holidayMinutes / 60) : null,
    byPost: Object.fromEntries(Object.entries(byPost).map(([key, value]) => [key, round2(value / 60)]))
  };
  const expected = payroll.hours && typeof payroll.hours === "object" ? payroll.hours : {};
  if (expected.ordinary !== undefined || expected.overtime !== undefined) {
    issues.push("Ore ordinarie e straordinarie rilevate sul cedolino, ma non confrontate automaticamente: la classificazione richiede regole contrattuali verificate.");
  }
  const differences = [];
  for (const [key, actual] of [["worked", totals.worked], ["worked_rest", totals.worked_rest], ["worked_permission", totals.worked_permission], ["night", totals.night], ["sunday", totals.sunday], ["holiday", totals.holiday]]) {
    if (actual === null) continue;
    const expectedValue = expected[key];
    if (expectedValue === null || expectedValue === undefined || expectedValue === "") continue;
    const numeric = Number(expectedValue);
    if (!Number.isFinite(numeric) || numeric < 0) { issues.push("Ore cedolino non valide per " + key + "."); continue; }
    const delta = round2(actual - numeric);
    if (Math.abs(delta) > toleranceHours) differences.push({ category: key, shiftsHours: actual, payrollHours: round2(numeric), delta });
  }
  if (!Object.keys(expected).length) issues.push("Il cedolino non contiene ore di confronto riconosciute: mostrare i totali turni senza dichiarare una corrispondenza.");
  return {
    status: issues.length || differences.length ? "review" : "matched",
    employee: payroll.employee,
    month: payroll.month,
    totals,
    differences,
    issues
  };
}
