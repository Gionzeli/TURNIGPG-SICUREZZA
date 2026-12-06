import { italianCalendarFlags } from "./italian-calendar.js";

const MINUTES_PER_DAY = 1440;
const NIGHT_START = 22 * 60;
const NIGHT_END = 6 * 60;

function parseClock(value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value ?? "")) {
    throw new Error("Orario non valido");
  }
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? "")) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function overlaps(aStart, aEnd, bStart, bEnd) {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

function nightMinutes(start, end) {
  let total = 0;
  const firstDay = Math.floor(start / MINUTES_PER_DAY);
  const lastDay = Math.floor(Math.max(start, end - 1) / MINUTES_PER_DAY);
  for (let day = firstDay; day <= lastDay; day += 1) {
    total += overlaps(start, end, day * MINUTES_PER_DAY + NIGHT_START, day * MINUTES_PER_DAY + MINUTES_PER_DAY);
    total += overlaps(start, end, day * MINUTES_PER_DAY, day * MINUTES_PER_DAY + NIGHT_END);
  }
  return total;
}

export function calculateShiftTotals(entries) {
  if (!Array.isArray(entries)) throw new Error("Elenco turni non valido");
  const allIntervals = [];
  const declaredRestDays = new Set();
  const dayBuckets = new Map();
  let totalMinutes = 0;
  let totalNightMinutes = 0;

  for (const entry of entries) {
    if (!isValidIsoDate(entry?.date)) throw new Error("Data turno non valida o non verificata");
    if (entry.ambiguous === true) throw new Error("Riga turno ambigua: correggi data e orari prima del calcolo");
    if (entry.restDay !== undefined && typeof entry.restDay !== "boolean") throw new Error("Indicatore riposo non valido");
    if (entry.restDay === true) {
      declaredRestDays.add(entry.date);
      dayBuckets.set(entry.date, {
        date: entry.date, minutes: 0, nightMinutes: 0, sundayMinutes: 0,
        holidayMinutes: 0, workedRestDayMinutes: 0, isRestDay: true,
        ...italianCalendarFlags(entry.date)
      });
    }
    if (!Array.isArray(entry.shifts) || (entry.shifts.length === 0 && entry.restDay !== true)) {
      throw new Error("Intervalli turno mancanti");
    }
    const dayStart = Date.parse(entry.date + "T00:00:00Z") / 60000;
    for (const shift of entry.shifts) {
      const startClock = parseClock(shift.start);
      const endClock = parseClock(shift.end);
      const duration = (endClock - startClock + MINUTES_PER_DAY) % MINUTES_PER_DAY;
      if (duration === 0) throw new Error("Turno di durata nulla o 24 ore: verifica manuale necessaria");
      const start = dayStart + startClock;
      const end = start + duration;
      if (allIntervals.some(existing => overlaps(start, end, existing.start, existing.end) > 0)) {
        throw new Error("Turni sovrapposti: verifica manuale necessaria");
      }
      allIntervals.push({ start, end, date: entry.date });
      totalMinutes += duration;
      totalNightMinutes += nightMinutes(start, end);
    }
  }

  const result = {
    totalMinutes,
    totalHours: totalMinutes / 60,
    nightMinutes: totalNightMinutes,
    nightHours: totalNightMinutes / 60,
    days: (() => {
      const byCalendarDate = new Map(dayBuckets);
      for (const interval of allIntervals) {
        let cursor = interval.start;
        while (cursor < interval.end) {
          const dayStart = Math.floor(cursor / MINUTES_PER_DAY) * MINUTES_PER_DAY;
          const segmentEnd = Math.min(interval.end, dayStart + MINUTES_PER_DAY);
          const date = new Date(dayStart * 60000).toISOString().slice(0, 10);
          const flags = italianCalendarFlags(date);
          const minutes = segmentEnd - cursor;
          const night = nightMinutes(cursor, segmentEnd);
          const day = byCalendarDate.get(date) ?? {
            date, minutes: 0, nightMinutes: 0, sundayMinutes: 0, holidayMinutes: 0,
            workedRestDayMinutes: 0, isRestDay: declaredRestDays.has(date), ...flags
          };
          day.minutes += minutes;
          day.nightMinutes += night;
          if (flags.isSunday) day.sundayMinutes += minutes;
          if (flags.isNationalHoliday) day.holidayMinutes += minutes;
          if (declaredRestDays.has(date)) day.workedRestDayMinutes += minutes;
          byCalendarDate.set(date, day);
          cursor = segmentEnd;
        }
      }
      return [...byCalendarDate.values()].sort((a, b) => a.date.localeCompare(b.date))
        .map(day => ({ ...day, hours: day.minutes / 60, nightHours: day.nightMinutes / 60 }));
    })()
  };
  const restDays = result.days.filter(day => day.isRestDay);
  result.restDayCount = restDays.length;
  result.restDayHours = restDays.reduce((sum, day) => sum + day.minutes, 0) / 60;
  result.workedRestDayHours = restDays.reduce((sum, day) => sum + day.workedRestDayMinutes, 0) / 60;
  result.sundayHours = result.days.reduce((sum, day) => sum + day.sundayMinutes, 0) / 60;
  result.holidayHours = result.days.reduce((sum, day) => sum + day.holidayMinutes, 0) / 60;
  return result;
}
