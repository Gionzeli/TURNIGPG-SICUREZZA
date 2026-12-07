const DATE_PATTERNS = [
  /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/,
  /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/
];
const ITALIAN_WEEKDAYS = { lun: 1, mar: 2, mer: 3, gio: 4, ven: 5, sab: 6, dom: 0 };

function rosterPeriodRange(pages) {
  const text = pages.map(page => String(page.text ?? "")).join("\n");
  const match = text.match(/\bDAL\s+(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})\s+AL\s+(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})\b/i);
  if (!match) return null;
  const [, d1, m1, y1, d2, m2, y2] = match;
  const start = new Date(Date.UTC(Number(y1), Number(m1) - 1, Number(d1)));
  const end = new Date(Date.UTC(Number(y2), Number(m2) - 1, Number(d2)));
  if (start.getUTCFullYear() !== Number(y1) || start.getUTCMonth() !== Number(m1) - 1 || start.getUTCDate() !== Number(d1) ||
      end.getUTCFullYear() !== Number(y2) || end.getUTCMonth() !== Number(m2) - 1 || end.getUTCDate() !== Number(d2) ||
      end < start || (end - start) / 86400000 > 31) return null;
  return { start, end };
}

function dateFromRosterDay(line, range) {
  if (!range) return null;
  const match = line.match(/^\s*(\d{1,2})\s+(lun|mar|mer|gio|ven|sab|dom)\b/i);
  if (!match) return null;
  const day = Number(match[1]);
  const weekday = ITALIAN_WEEKDAYS[match[2].toLowerCase()];
  const matches = [];
  for (let cursor = new Date(range.start); cursor <= range.end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    if (cursor.getUTCDate() === day && cursor.getUTCDay() === weekday) matches.push(cursor.toISOString().slice(0, 10));
  }
  return matches.length === 1 ? matches[0] : null;
}

const TIME_RANGE = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(?:-|–|—|a|alle|\s+)\s*([01]?\d|2[0-3])[:.]([0-5]\d)\b/gi;
const WEEKDAYS = {
  lun: 1, mar: 2, mer: 3, gio: 4, ven: 5, sab: 6, dom: 0
};

function validDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date;
}

function parsePeriodRange(text) {
  const match = String(text).match(/\b(?:dal|periodo\s+dal)\s+(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\s+(?:al|fino\s+al)\s+(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/i);
  if (!match) return null;
  const start = validDate(Number(match[3]), Number(match[2]), Number(match[1]));
  const end = validDate(Number(match[6]), Number(match[5]), Number(match[4]));
  if (!start || !end || end < start || (end - start) / 86400000 > 45) return null;
  return { start, end };
}

function dateFromRosterRow(line, period) {
  if (!period) return { date: null, reason: "data_non_trovata" };
  const match = String(line).match(/^\s*(\d{1,2})\s+(lun(?:edì|edi)?|mar(?:tedì|tedi)?|mer(?:coledì|coledi)?|gio(?:vedì|vedi)?|ven(?:erdì|erdi)?|sab(?:ato)?|dom(?:enica)?)\b/i);
  if (!match) return { date: null, reason: "data_non_trovata" };
  const day = Number(match[1]);
  const weekdayText = match[2].slice(0, 3).toLocaleLowerCase("it");
  const expectedWeekday = WEEKDAYS[weekdayText];
  const matches = [];
  for (let cursor = new Date(period.start); cursor <= period.end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    if (cursor.getUTCDate() === day && cursor.getUTCDay() === expectedWeekday) {
      matches.push(cursor.toISOString().slice(0, 10));
    }
  }
  if (matches.length === 1) return { date: matches[0] };
  return { date: null, reason: matches.length > 1 ? "data_ambigua_nel_periodo" : "giorno_settimana_non_coincidente" };
}

function isoDate(line, fallbackYear, period) {
  for (const pattern of DATE_PATTERNS) {
    const match = pattern.exec(line);
    if (!match) continue;
    let year, month, day;
    if (pattern === DATE_PATTERNS[1]) {
      [, year, month, day] = match;
    } else {
      [, day, month, year] = match;
      year = year ? (year.length === 2 ? `20${year}` : year) : fallbackYear;
    }
    if (!year) return { date: null, reason: "anno_non_determinato" };
    const y = Number(year), m = Number(month), d = Number(day);
    if (!validDate(y, m, d)) return { date: null, reason: "data_non_valida" };
    return { date: `${String(y).padStart(4,"0")}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}` };
  }
  return dateFromRosterRow(line, period);
}

export function findShiftCandidates(pages, { periodYear = null } = {}) {
  const candidates = [];
  const periodRange = rosterPeriodRange(pages);
  for (const page of pages) {
    const text = String(page.text ?? "");
    const period = parsePeriodRange(text);
    const lines = text.split(/\n|(?<=\s{2,})/).map(x => x.trim()).filter(Boolean);
    for (const line of lines) {
      const ranges = [...line.matchAll(new RegExp(TIME_RANGE.source, "gi"))];
      const parsedDate = isoDate(line, periodYear, period);
      const restDay = /\b(riposo|giorno libero)\b/i.test(line);
      if (!ranges.length) {
        if (restDay && parsedDate.date) {
          candidates.push({
            pageNumber: page.pageNumber,
            sourceExcerpt: line.slice(0, 500),
            value: { date: parsedDate.date, shifts: [], restDay: true, dateWarning: parsedDate.reason },
            ambiguous: false,
            extractionSource: page.source ?? "pdf-text",
            ocrConfidence: page.ocrConfidence ?? null
          });
        }
        continue;
      }
      const shifts = ranges.map(match => {
        const start = `${match[1].padStart(2,"0")}:${match[2]}`;
        const end = `${match[3].padStart(2,"0")}:${match[4]}`;
        const startMinutes = Number(match[1]) * 60 + Number(match[2]);
        const endMinutes = Number(match[3]) * 60 + Number(match[4]);
        const durationMinutes = (endMinutes - startMinutes + 1440) % 1440;
        return { start, end, durationMinutes };
      });
      const hasAmbiguousDate = !parsedDate.date;
      candidates.push({
        pageNumber: page.pageNumber,
        sourceExcerpt: line.slice(0, 500),
        value: { date: parsedDate.date, shifts, ...(restDay ? { restDay: true } : {}), dateWarning: parsedDate.reason },
        ambiguous: hasAmbiguousDate || shifts.some(shift => shift.durationMinutes === 0),
        extractionSource: page.source ?? "pdf-text",
        ocrConfidence: page.ocrConfidence ?? null
      });
    }
  }
  return candidates;
}
