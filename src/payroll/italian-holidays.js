function assertDateParts(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new TypeError("Data non valida");
  }
  return date;
}

function easterSundayUtc(year) {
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

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function addDaysUtc(date, days) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function getItalianPublicHolidayInfo(dateValue, { patronSaintDate = null } = {}) {
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(String(dateValue ?? ""));
  if (!match) throw new TypeError("Data non valida: usare YYYY-MM-DD");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  assertDateParts(year, month, day);

  const fixed = new Map([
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
  const key = match[2] + "-" + match[3];
  const fixedName = fixed.get(key);
  const easterSunday = easterSundayUtc(year);
  const easterMonday = isoDate(addDaysUtc(easterSunday, 1));
  const isEasterMonday = dateValue === easterMonday;
  const isPatronSaint = patronSaintDate === dateValue;
  const isSunday = assertDateParts(year, month, day).getUTCDay() === 0;
  const isPublicHoliday = Boolean(fixedName || isEasterMonday || isPatronSaint);

  return {
    date: dateValue,
    isSunday,
    isPublicHoliday,
    isPatronSaint,
    holidayName: fixedName || (isEasterMonday ? "Lunedì dell'Angelo" : isPatronSaint ? "Santo Patrono" : null),
    isFourthNovemberContractLeave: dateValue === year + "-11-04",
    fourthNovemberNote: dateValue === year + "-11-04"
      ? "Il 4 novembre è una giornata di permesso retribuito prevista dalla disciplina HV17 della Vigilanza privata; verificare il sistema orario applicato e l'eventuale assorbimento nel 6+1+1."
      : null
  };
}
