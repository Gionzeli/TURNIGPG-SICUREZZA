/**
 * Conservative reconciliation between imported service shifts and payslip attendance rows.
 * Overnight shifts are split at midnight so each date is compared with its own attendance row.
 * It never infers missing shifts, treats leave as worked time, or changes source records.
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
    return m && Number(m[1]) < 24 && Number(m[2]) < 60
      ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const start = parse(shift.start_time), end = parse(shift.end_time);
  if (start === null || end === null || start === end) return null;
  return end > start ? end - start : 1440 - start + end;
}
function clockMinutes(value) {
  const match = String(value || "").match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]), minute = Number(match[2]);
  return hour < 24 && minute < 60 ? hour * 60 + minute : null;
}
function nextDate(value) {
  const date = new Date(value + "T12:00:00.000Z");
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
function addMinutes(map, date, minutes) {
  if (minutes > 0) map.set(date, (map.get(date) || 0) + minutes);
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
  const invalidShifts = [];
  let overnightSplitCount = 0;
  for (const shift of shifts) {
    if (!shift || !validDate(shift.date)) { invalidShifts.push(shift || null); continue; }
    if (!["turno", "turno_riposo", "riposo_lavorato", "riposo_compensativo_lavorato"].includes(String(shift.type || "").toLowerCase()) &&
        !(shift.rest_worked === true && ["weekly_rest", "compensatory_rest"].includes(shift.rest_role))) continue;
    const minutes = durationMinutes(shift);
    if (minutes === null) { invalidShifts.push(shift); continue; }
    const start = clockMinutes(shift.start_time);
    const end = clockMinutes(shift.end_time);
    if (start !== null && end !== null && end <= start) {
      // Use the recorded total duration, but allocate the portion before midnight
      // to the service date and the remainder to the following calendar date.
      const beforeMidnight = Math.min(minutes, 1440 - start);
      const afterMidnight = Math.max(0, minutes - beforeMidnight);
      addMinutes(shiftDays, shift.date, beforeMidnight);
      addMinutes(shiftDays, nextDate(shift.date), afterMidnight);
      overnightSplitCount++;
    } else {
      addMinutes(shiftDays, shift.date, minutes);
    }
  }
  const attendanceDays = new Map();
  for (const day of attendance) {
    if (!day || !validDate(day.date)) continue;
    const ordinary = toMinutes(day.ordinary_hours);
    const overtime = toMinutes(day.overtime_hours);
    if (ordinary === null && overtime === null) continue;
    attendanceDays.set(day.date, (attendanceDays.get(day.date) || 0) + (ordinary || 0) + (overtime || 0));
  }
  const allDates = [...new Set([...shiftDays.keys(), ...attendanceDays.keys()])].sort();
  const dates = allDates.filter(date => (shiftDays.get(date) || 0) > 0 || (attendanceDays.get(date) || 0) > 0);
  let compared = dates.map(date => {
    const hasShift = shiftDays.has(date);
    const hasAttendance = attendanceDays.has(date);
    const shiftMinutes = shiftDays.get(date) || 0;
    const attendanceMinutes = attendanceDays.get(date) || 0;
    const differenceMinutes = attendanceMinutes - shiftMinutes;
    const withinTolerance = Math.abs(differenceMinutes) <= Math.max(0, Number(toleranceMinutes) || 0);
    let status, explanation;
    if (!hasShift && hasAttendance && attendanceMinutes > 0) {
      status = "missing_in_app";
      explanation = "Lo statino aziendale riporta ore lavorate, ma nell'app non risulta un turno inserito per questa data.";
    } else if (hasShift && !hasAttendance && shiftMinutes > 0) {
      status = "missing_in_statino";
      explanation = "Nell'app risultano ore di un turno lavorato, ma nello statino non è stata trovata una riga presenze per questa data.";
    } else if (withinTolerance) {
      status = "matched";
      explanation = "Ore dei turni, comprese le quote dei turni notturni attribuite dopo mezzanotte, coincidenti con lo statino.";
    } else if (differenceMinutes > 0) {
      status = "missing_app_hours";
      explanation = "Nello statino risultano più ore che nell'app: possibile turno o segmento non inserito.";
    } else {
      status = "extra_app_hours";
      explanation = "Nell'app risultano più ore che nello statino: verificare durata, duplicati o variazioni del servizio.";
    }
    return {
      date, shiftMinutes, attendanceMinutes, differenceMinutes, status,
      missingAppMinutes: Math.max(0, differenceMinutes),
      extraAppMinutes: Math.max(0, -differenceMinutes),
      explanation
    };
  });
  const shiftTotalMinutes = compared.reduce((sum, day) => sum + day.shiftMinutes, 0);
  const attendanceTotalMinutes = compared.reduce((sum, day) => sum + day.attendanceMinutes, 0);
  const positiveDateDifference = compared.reduce((sum, day) => sum + Math.max(0, day.differenceMinutes), 0);
  const negativeDateDifference = compared.reduce((sum, day) => sum + Math.max(0, -day.differenceMinutes), 0);
  // When monthly totals reconcile but daily differences cancel exactly,
  // report date attribution for review instead of inventing missing/extra work.
  const dateAllocationReview = Math.abs(attendanceTotalMinutes - shiftTotalMinutes) <= Math.max(0, Number(toleranceMinutes) || 0) &&
    positiveDateDifference > Math.max(0, Number(toleranceMinutes) || 0) &&
    negativeDateDifference > Math.max(0, Number(toleranceMinutes) || 0) &&
    Math.abs(positiveDateDifference - negativeDateDifference) <= Math.max(0, Number(toleranceMinutes) || 0);
  if (dateAllocationReview) {
    compared = compared.map(day => ["missing_in_app", "missing_app_hours", "missing_in_statino", "extra_app_hours"].includes(day.status)
      ? { ...day, status: "date_allocation_review",
          explanation: "Il totale mensile delle ore coincide con lo statino, ma alcune quantità risultano attribuite a date diverse. Verificare la data di competenza della presenza: non viene classificata come ora mancante o in eccesso." }
      : day);
  }
  const missingInAppDates = compared.filter(day => ["missing_in_app", "missing_app_hours"].includes(day.status)).map(day => day.date);
  const missingInStatinoDates = compared.filter(day => day.status === "missing_in_statino").map(day => day.date);
  const extraAppDates = compared.filter(day => day.status === "extra_app_hours").map(day => day.date);
  return {
    status: compared.length === 0 ? "incomplete" : compared.some(day => ["missing_in_app", "missing_app_hours", "missing_in_statino", "extra_app_hours"].includes(day.status)) ? "attention" : dateAllocationReview ? "review_required" : "matched",
    comparedDayCount: compared.length,
    differenceDayCount: compared.filter(day => ["missing_in_app", "missing_app_hours", "missing_in_statino", "extra_app_hours"].includes(day.status)).length,
    dateAllocationReviewDayCount: compared.filter(day => day.status === "date_allocation_review").length,
    missingInAppDates,
    missingInStatinoDates,
    extraAppDates,
    overnightSplitCount,
    overnightReviewDayCount: 0,
    days: compared,
    totals: {
      comparableDayCount: compared.length,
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
      "I turni oltre mezzanotte sono divisi tra la data di inizio e quella successiva usando l'orario registrato.",
      "Ferie e permessi non vengono sommati alle ore lavorate.",
      "Le differenze effettive tra le ore giornaliere restano segnalate senza correzioni automatiche.",
      "Nessuna correzione o modifica automatica dei documenti."
    ]
  };
}
