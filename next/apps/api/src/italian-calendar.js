const FIXED_HOLIDAYS = new Map([
  ["01-01", "Capodanno"],
  ["01-06", "Epifania"],
  ["04-25", "Festa della Liberazione"],
  ["05-01", "Festa del Lavoro"],
  ["06-02", "Festa della Repubblica"],
  ["08-15", "Ferragosto"],
  ["11-01", "Ognissanti"],
  ["12-08", "Immacolata Concezione"],
  ["12-25", "Natale"],
  ["12-26", "Santo Stefano"]
]);

function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

export function italianCalendarFlags(isoDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate ?? "")) {
    throw new Error("Data calendario non valida");
  }
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new Error("Data calendario non valida");
  }
  const fixedName = FIXED_HOLIDAYS.get(isoDate.slice(5));
  const easter = easterSunday(year);
  const isEasterSunday = easter.getUTCFullYear() === year && easter.getUTCMonth() + 1 === month && easter.getUTCDate() === day;
  const easterMonday = new Date(easter);
  easterMonday.setUTCDate(easterMonday.getUTCDate() + 1);
  const isEasterMonday = easterMonday.getUTCFullYear() === year && easterMonday.getUTCMonth() + 1 === month && easterMonday.getUTCDate() === day;
  const holidayName = fixedName ?? (isEasterSunday ? "Pasqua" : isEasterMonday ? "Lunedì dell'Angelo" : null);
  return {
    isSunday: date.getUTCDay() === 0,
    isNationalHoliday: Boolean(holidayName),
    nationalHolidayName: holidayName
  };
}
