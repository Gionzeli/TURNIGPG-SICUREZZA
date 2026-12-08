const MONTHS = {
  gennaio: 1, febbraio: 2, marzo: 3, aprile: 4, maggio: 5, giugno: 6,
  luglio: 7, agosto: 8, settembre: 9, ottobre: 10, novembre: 11, dicembre: 12
};
const WEEKDAYS = { LU: 1, MA: 2, ME: 3, GI: 4, VE: 5, SA: 6, DO: 0 };

function parseHm(value) {
  const match = String(value ?? "").match(/^(\d{1,3}),(\d{2})$/);
  if (!match || Number(match[2]) > 59) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function monthYear(text) {
  const match = String(text).match(/\b(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\s+(20\d{2})\b/i);
  if (!match) return null;
  return { month: MONTHS[match[1].toLowerCase()], year: Number(match[2]) };
}

function dateForRow(year, month, day, weekday) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day || date.getUTCDay() !== WEEKDAYS[weekday]) return null;
  return date.toISOString().slice(0, 10);
}

export function findAttendanceCandidates(pages) {
  const candidates = [];
  for (const page of pages) {
    const text = String(page.text ?? "");
    if (!/GIORNO/i.test(text) || !/(?:GIUSTIFICATIVI|TIMBRATURE)/i.test(text)) continue;
    const period = monthYear(text);
    if (!period) continue;
    const lines = text.split(/\n+/).map(line => line.trim()).filter(Boolean);
    const summaryLines = lines.filter(line =>
      /ore\s+ordinarie\s+\d{1,3},\d{2}\s*hm/i.test(line) ||
      /\b[A-Z]{2,4}\s+[A-ZÀ-Ü][A-ZÀ-Ü\s'.-]{1,30}\s+\d{1,3},\d{2}\s*hm\b/i.test(line)
    );
    for (const line of lines) {
      const row = line.match(/^\s*(LU|MA|ME|GI|VE|SA|DO)\s+(\d{1,2})\b(.*)$/i);
      if (!row) continue;
      const weekday = row[1].toUpperCase();
      const dayNumber = Number(row[2]);
      const tail = row[3];
      const date = dateForRow(period.year, period.month, dayNumber, weekday);
      const justifications = [...tail.matchAll(/\b([A-Z]{2,4})\s+(\d{1,3},\d{2})\b/g)]
        .map(match => ({ code: match[1], minutes: parseHm(match[2]), printedQuantity: match[2] }));
      const remainder = tail.replace(/\b[A-Z]{2,4}\s+\d{1,3},\d{2}\b/g, " ");
      const quantities = [...remainder.matchAll(/\b(\d{1,3},\d{2})\b/g)].map(match => match[1]);
      const ordinaryMinutes = quantities.length > 0 ? parseHm(quantities[0]) : null;
      const overtimeMinutes = quantities.length > 1 ? parseHm(quantities[1]) : null;
      const explicitRestDay = /\bRIPOSO\b|\bRIP\b/i.test(tail);
      if (!justifications.length && ordinaryMinutes === null && overtimeMinutes === null && !explicitRestDay) continue;
      candidates.push({
        fieldKey: "attendance_day",
        pageNumber: page.pageNumber,
        sourceExcerpt: line.slice(0, 500),
        candidateValue: {
          date,
          weekday,
          ordinaryMinutes,
          overtimeMinutes,
          justifications,
          restDay: explicitRestDay
        },
        alternatives: [],
        ambiguous: !date || quantities.length > 2 || justifications.some(item => item.minutes === null),
        extractionSource: page.source ?? "pdf-text",
        ocrConfidence: page.ocrConfidence ?? null
      });
    }
    const ordinary = text.match(/ore\s+ordinarie\s+(\d{1,3},\d{2})\s*hm/i);
    const codeTotals = [];
    for (const line of summaryLines) {
      const match = line.match(/\b([A-Z]{2,4})\s+([A-ZÀ-Ü][A-ZÀ-Ü\s'.-]{1,30}?)\s+(\d{1,3},\d{2})\s*hm\b/i);
      if (match && match[1].toUpperCase() !== "ORE") codeTotals.push({
        code: match[1].toUpperCase(),
        description: match[2].trim(),
        minutes: parseHm(match[3]),
        printedQuantity: match[3]
      });
    }
    if (ordinary || codeTotals.length) {
      const excerpt = summaryLines.join(" ").slice(0, 1000);
      candidates.push({
        fieldKey: "attendance_summary",
        pageNumber: page.pageNumber,
        sourceExcerpt: excerpt,
        candidateValue: {
          month: period.month,
          year: period.year,
          ordinaryMinutes: ordinary ? parseHm(ordinary[1]) : null,
          ordinaryPrinted: ordinary?.[1] ?? null,
          codeTotals
        },
        alternatives: [],
        ambiguous: Boolean(ordinary && parseHm(ordinary[1]) === null) ||
          codeTotals.some(item => item.minutes === null),
        extractionSource: page.source ?? "pdf-text",
        ocrConfidence: page.ocrConfidence ?? null
      });
    }
  }
  return candidates;
}
