const DATE_PATTERNS = [
  /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/,
  /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/
];
const TIME_RANGE = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(?:-|–|—|a|alle)\s*([01]?\d|2[0-3])[:.]([0-5]\d)\b/gi;

function isoDate(line, fallbackYear) {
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
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
      return { date: null, reason: "data_non_valida" };
    }
    return { date: `${String(y).padStart(4,"0")}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}` };
  }
  return { date: null, reason: "data_non_trovata" };
}

export function findShiftCandidates(pages, { periodYear = null } = {}) {
  const candidates = [];
  for (const page of pages) {
    const lines = String(page.text ?? "").split(/\n|(?<=\s{2,})/).map(x => x.trim()).filter(Boolean);
    for (const line of lines) {
      const ranges = [...line.matchAll(new RegExp(TIME_RANGE.source, "gi"))];
      const parsedDate = isoDate(line, periodYear);
      const restDay = /\\b(riposo|giorno libero)\\b/i.test(line);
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
