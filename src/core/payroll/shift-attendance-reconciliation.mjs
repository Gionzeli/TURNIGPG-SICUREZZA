/**
 * Conservative reconciliation between imported service shifts and payslip attendance rows.
 * Compares only dates explicitly present in both sources. It never infers missing shifts,
 * treats leave as worked time, or changes source records.
 */
const MINUTES_TOLERANCE = 1;

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const d = new Date(value + "T12:00:00.000Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}
function toMinutes(hours) {
  if (hours === null || hours === undefined || hours === "") return null;
  const value = Number(hours);
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 60) : null;
}
function durationMinutes(shift) {
  if (shift.hours !== null && shift.hours !== undefined && shift.hours !== "" &&
      Number.isFinite(Number(shift.hours)) && Number(shift.hours) >= 0) {
    return Math.round(Number(shift.hours) * 60);
  }
  const parse = value => {
    const m = String(value || "").match(/^(\d{2}):(\d{2})$/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const start = parse(shift.start_time), end = parse(shift.end_time);
  if (start === null || end === null || start === end) return null;
  return end > start ? end - start : 1440 - start + end;
}
function isOvernight(shift) {
  return Boolean(shift.start_time && shift.end_time && shift.end_time <= shift.start_time);
}

/**
 * shifts: records from shift-document-reader.js (date,type,hours,start_time,end_time,post)
 * attendance: parsePayrollAttendanceFromText(...).days
 * Ordinary and overtime are counted as worked time; ferie is deliberately excluded.
 */
export function reconcileShiftAttendance({ shifts = [], attendance = [], toleranceMinutes = MINUTES_TOLERANCE } = {}) {
  if (!Array.isArray(shifts) || !Array.isArray(attendance)) {
    throw new TypeError("shifts and attendance must be arrays");
  }
  const shiftDays = new Map();
  const overnightDates = new Set();
  const invalidShifts = [];
  for (const shift of shifts) {
    if (!shift || !validDate(shift.date)) { invalidShifts.push(shift || null); continue; }
    if (!["turno", "turno_riposo", "riposo_lavorato", "riposo_compensativo_lavorato"].includes(String(shift.type || "").toLowerCase())) continue;
    const minutes = durationMinutes(shift);
    if (minutes === null) { invalidShifts.push(shift); continue; }
    shiftDays.set(shift.date, (shiftDays.get(shift.date) || 0) + minutes);
    if (isOvernight(shift)) overnightDates.add(shift.date);
  }
  const attendanceDays = new Map();
  for (const day of attendance) {
    if (!day || !validDate(day.date)) continue;
    const ordinary = toMinutes(day.ordinary_hours);
    const overtime = toMinutes(day.overtime_hours);
    if (ordinary === null && overtime === null) continue;
    attendanceDays.set(day.date, (attendanceDays.get(day.date) || 0) + (ordinary || 0) + (overtime || 0));
  }
  const dates = [...shiftDays.keys()].filter(date => attendanceDays.has(date)).sort();
  const compared = dates.map(date => {
    const shiftMinutes = shiftDays.get(date);
    const attendanceMinutes = attendanceDays.get(date);
    const differenceMinutes = attendanceMinutes - shiftMinutes;
    const overnight = overnightDates.has(date);
    const withinTolerance = Math.abs(differenceMinutes) <= Math.max(0, Number(toleranceMinutes) || 0);
    return {
      date, shiftMinutes, attendanceMinutes, differenceMinutes,
      status: overnight ? "review_overnight_allocation" : withinTolerance ? "matched" : "difference",
      explanation: overnight
        ? "Turno oltre mezzanotte: il prospetto presenze può attribuire le ore al giorno di calendario successivo; confronto giornaliero non conclusivo."
        : withinTolerance ? "Ore dei turni e ore dello statino coincidenti." : "Le ore registrate nello statino differiscono dai turni importati."
    };
  });
  const comparable = compared.filter(day => day.status !== "review_overnight_allocation");
  const shiftTotalMinutes = comparable.reduce((sum, day) => sum + day.shiftMinutes, 0);
  const attendanceTotalMinutes = comparable.reduce((sum, day) => sum + day.attendanceMinutes, 0);
  return {
    status: compared.length === 0 ? "incomplete" : compared.some(day => day.status === "difference") ? "attention" :
      compared.some(day => day.status === "review_overnight_allocation") ? "review_required" : "matched",
    comparedDayCount: compared.length,
    differenceDayCount: compared.filter(day => day.status === "difference").length,
    overnightReviewDayCount: compared.filter(day => day.status === "review_overnight_allocation").length,
    days: compared,
    totals: {
      comparableDayCount: comparable.length,
      shiftMinutes: shiftTotalMinutes,
      attendanceMinutes: attendanceTotalMinutes,
      differenceMinutes: attendanceTotalMinutes - shiftTotalMinutes
    },
    excluded: {
      shiftDatesWithoutAttendance: [...shiftDays.keys()].filter(date => !attendanceDays.has(date)).sort(),
      attendanceDatesWithoutShift: [...attendanceDays.keys()].filter(date => !shiftDays.has(date)).sort(),
      invalidShiftCount: invalidShifts.length
    },
    safeguards: [
      "Confronta soltanto date presenti in entrambe le fonti.",
      "Ferie e permessi non vengono sommati alle ore lavorate.",
      "I turni notturni restano da verificare perché lo statino può distribuirli sul giorno successivo.",
      "Nessuna correzione o modifica automatica dei documenti."
    ]
  };
}
