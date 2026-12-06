// Motore deterministico per il confronto cedolino/turni.
// Non deduce valori mancanti: confronta esclusivamente ore esplicitamente riconosciute.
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
  const monthShifts = shifts.filter(item => String(item?.date || "").startsWith(payroll.month));
  if (!monthShifts.length) {
    return { status: "review", issues: ["Nessun turno trovato nel mese del cedolino."], totals: null, differences: [] };
  }
  let workedMinutes = 0, nightMinutes = 0, sundayMinutes = 0, holidayMinutes = 0, holidayCoverage = false;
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
    workedMinutes += duration;
    const startAbsolute = start, endAbsolute = start + duration;
    for (let day = Math.floor(startAbsolute / 1440); day <= Math.floor((endAbsolute - 1) / 1440); day++) {
      const segmentStart = Math.max(startAbsolute, day * 1440);
      const segmentEnd = Math.min(endAbsolute, (day + 1) * 1440);
      const date = new Date(shift.date + "T00:00:00Z");
      date.setUTCDate(date.getUTCDate() + day);
      if (date.getUTCDay() === 0) sundayMinutes += segmentEnd - segmentStart;
      if (shift.is_holiday === true) { holidayCoverage = true; holidayMinutes += segmentEnd - segmentStart; }
      const windowStart = day * 1440 + 22 * 60;
      const windowEnd = (day + 1) * 1440 + 6 * 60;
      nightMinutes += Math.max(0, Math.min(endAbsolute, windowEnd) - Math.max(startAbsolute, windowStart));
    }
    const post = String(shift.post || "Postazione non indicata").trim().slice(0, 120);
    byPost[post] = (byPost[post] || 0) + duration;
  }
  const totals = {
    worked: round2(workedMinutes / 60),
    night: round2(nightMinutes / 60),
    sunday: round2(sundayMinutes / 60),
    holiday: holidayCoverage ? round2(holidayMinutes / 60) : null,
    byPost: Object.fromEntries(Object.entries(byPost).map(([key, value]) => [key, round2(value / 60)]))
  };
  const expected = payroll.hours && typeof payroll.hours === "object" ? payroll.hours : {};
  const differences = [];
  for (const [key, actual] of [["worked", totals.worked], ["night", totals.night], ["sunday", totals.sunday], ["holiday", totals.holiday]]) {\n    if (actual === null) continue;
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
