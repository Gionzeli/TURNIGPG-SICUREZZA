const PAYROLL_LABELS = [
  ["net_pay", /netto\s+(?:in\s+)?busta|netto\s+da\s+pagare|netto\s+del\s+mese/i],
  ["gross_total", /totale\s+competenze/i],
  ["withholdings_total", /totale\s+trattenute/i],
  ["base_pay", /paga\s+base|retribuzione\s+base|minimo\s+tabellare/i],
  ["seniority_steps", /scatti\s+di\s+anzianit[aà]|\bscatti\b/i],
  ["overtime_pay", /straordinari(?:o|a|e)?|straord\./i],
  ["night_pay", /notturn(?:o|a|i|e)/i],
  ["sunday_pay", /domenical(?:e|i)/i],
  ["holiday_pay", /festiv(?:o|a|i|e)/i],
  ["rest_not_taken_pay", /riposo\s+non\s+godut[oi]/i],
  ["worked_rest_pay", /riposo\s+lavorat[oi]/i],
  ["regional_additional_tax", /addizionale\s+regionale/i],
  ["municipal_additional_tax", /addizionale\s+comunale/i],
  ["municipal_advance_tax", /acconto\s+addiz(?:ionale|\.)\s+comunale/i],
  ["employee_social_security", /contributi?\s+(?:inps|previdenzial[ei])|inps\s+lavorator[ei]/i],
  ["irpef_withholding", /irpef\s+(?:trattenut[ae]|netta)|ritenute?\s+irpef/i],
  ["fifth_assignment", /cessione\s+(?:del\s+)?quinto/i],
  ["garnishment", /pignoramento/i],
  ["paid_ordinary_hours", /ore\s+ordinarie(?:\s+(?:retribuite|pagate))?/i],
  ["paid_overtime_hours", /ore\s+straordinarie(?:\s+(?:retribuite|pagate))?/i],
  ["paid_night_hours", /ore\s+notturne\s+(?:retribuite|pagate)/i],
  ["paid_sunday_hours", /ore\s+domenicali\s+(?:retribuite|pagate)/i],
  ["paid_holiday_hours", /ore\s+festive\s+(?:retribuite|pagate)/i]
];
const MONEY = /(?:\d{1,3}(?:[. ]\d{3})+|\d+)[,.]\d{2,5}/g;
const DATE = /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/;
const CLOCKS = /\b([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*(?:-|–|—|a|alle)\s*|\s+)([01]?\d|2[0-3])[:.]([0-5]\d)\b/gi;
const WEEKDAY_ROW = /^\s*(\d{1,2})\s+(lun(?:edì|edi)?|mar(?:tedì|tedi)?|mer(?:coledì|coledi)?|gio(?:vedì|vedi)?|ven(?:erdì|erdi)?|sab(?:ato)?|dom(?:enica)?)\b/i;
const WEEKDAY_INDEX = { lun: 1, mar: 2, mer: 3, gio: 4, ven: 5, sab: 6, dom: 0 };
const PERIOD = /\b(?:dal|periodo\s+dal)\s+(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\s+(?:al|fino\s+al)\s+(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/i;

function validIsoDate(year, month, day) {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function printedPeriod(pages) {
  const text = pages.map(page => String(page.text ?? "")).join("\n");
  const match = PERIOD.exec(text);
  if (!match) return null;
  const start = new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])));
  const end = new Date(Date.UTC(Number(match[6]), Number(match[5]) - 1, Number(match[4])));
  if (!validIsoDate(Number(match[3]), Number(match[2]), Number(match[1])) ||
      !validIsoDate(Number(match[6]), Number(match[5]), Number(match[4])) ||
      end < start || (end - start) / 86400000 > 45) return null;
  return { start, end };
}

function resolveWeekdayRow(line, period) {
  if (!period) return null;
  const match = WEEKDAY_ROW.exec(line);
  if (!match) return null;
  const day = Number(match[1]);
  const weekday = WEEKDAY_INDEX[match[2].slice(0, 3).toLocaleLowerCase("it")];
  const matches = [];
  for (let cursor = new Date(period.start); cursor <= period.end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    if (cursor.getUTCDate() === day && cursor.getUTCDay() === weekday) {
      matches.push(cursor.toISOString().slice(0, 10));
    }
  }
  return matches.length === 1 ? matches[0] : null;
}

export function extractLocalCandidates(pages, documentType, periodYear = null) {
  const results = [];
  const period = printedPeriod(pages);
  for (const page of pages) {
    const pageText = String(page.text ?? "");
    const lines = pageText.split(/\n+/).map(line => line.trim()).filter(Boolean);

    if (documentType === "payslip") {
      const headerIndex = lines.findIndex(line => /paga\s+base.*scatti|scatti.*paga\s+base/i.test(line));
      if (headerIndex >= 0) {
        for (const candidateLine of lines.slice(headerIndex + 1, headerIndex + 5)) {
          const values = [...candidateLine.matchAll(new RegExp(MONEY.source, "g"))].map(match => match[0]);
          if (values.length >= 2) {
            for (const [fieldKey, value] of [["base_pay", values[0]], ["seniority_steps", values[1]]]) {
              results.push({
                type: "payroll", fieldKey, pageNumber: page.pageNumber,
                value, alternatives: [value], ambiguous: false,
                sourceExcerpt: candidateLine.slice(0, 400)
              });
            }
            break;
          }
        }
      }
    }
    if (documentType === "payslip") {
      const attendancePage = /\bGIORNO\b/i.test(pageText) && /GIUSTIFICATIVI|TIMBRATURE/i.test(pageText);
      if (attendancePage) {
        const attendanceLabels = [
          ["attendance_ordinary_hours", /ore\s+ordinarie\s+(\d{1,3})[,.](\d{2})\s*hm/i],
          ["attendance_overtime_hours", /straordinario\s+(\d{1,3})[,.](\d{2})\s*hm/i],
          ["attendance_leave_hours", /ferie\s+(\d{1,3})[,.](\d{2})\s*hm/i],
          ["attendance_permit_hours", /permess[io]\s+(\d{1,3})[,.](\d{2})\s*hm/i]
        ];
        for (const [fieldKey, pattern] of attendanceLabels) {
          const match = pattern.exec(pageText);
          if (!match) continue;
          const hours = Number(match[1]);
          const minutes = Number(match[2]);
          if (minutes >= 60) continue;
          const decimal = hours + minutes / 60;
          results.push({
            type: "payroll", fieldKey, pageNumber: page.pageNumber,
            value: decimal.toFixed(2), originalValue: match[0],
            unit: "decimal_hours", sourceExcerpt: match[0],
            alternatives: [decimal.toFixed(2)], ambiguous: false
          });
        }
      }
      for (const line of lines) {
        for (const [fieldKey, pattern] of PAYROLL_LABELS) {
          if (attendancePage && ["paid_ordinary_hours", "paid_overtime_hours"].includes(fieldKey)) continue;
          if (fieldKey === "overtime_pay" && /ore\s+straordinarie/i.test(line)) continue;
          if (!pattern.test(line)) continue;
          const isHours = fieldKey.startsWith("paid_") && fieldKey.endsWith("_hours");
          const quantitySource = fieldKey === "overtime_pay" || fieldKey === "worked_rest_pay"
            ? line.slice(pattern.exec(line)?.index ?? 0)
            : line;
          const quantity = isHours || fieldKey === "overtime_pay" || fieldKey === "worked_rest_pay"
            ? [...quantitySource.matchAll(/(\d{1,3}(?:[. ]\d{3})*[, .]\d{2,5})\s*ORE\b/gi)].map(m => m[1].replace(/ /g, ""))
            : [];
          if (isHours) {
            const explicitLabel = fieldKey === "paid_ordinary_hours"
              ? /ore\\s+ordinarie(?:\\s+(?:retribuite|pagate))?\\s*[:=]?\\s*(\\d{1,3}(?:[.,]\\d{1,5})?)/i
              : /ore\\s+straordinarie(?:\\s+(?:retribuite|pagate))?\\s*[:=]?\\s*(\\d{1,3}(?:[.,]\\d{1,5})?)/i;
            const labeledHours = explicitLabel.exec(line)?.[1];
            if (labeledHours) quantity.splice(0, quantity.length, labeledHours);
          }
          if ((isHours || fieldKey === "overtime_pay" || fieldKey === "worked_rest_pay") && quantity.length === 0) {
            const labelPattern = fieldKey === "paid_ordinary_hours"
              ? /ore\s+ordinarie(?:\s+(?:retribuite|pagate))?\s*[:=]?\s*(\d{1,3}(?:[.,]\d{1,5})?)/i
              : fieldKey === "paid_overtime_hours" || fieldKey === "overtime_pay"
                ? /ore\s+straordinarie(?:\s+(?:retribuite|pagate))?\s*[:=]?\s*(\d{1,3}(?:[.,]\d{1,5})?)/i
                : fieldKey === "worked_rest_pay"
                  ? /ore\s+(?:di\s+)?riposo\s+lavorat[oi]\s*[:=]?\s*(\d{1,3}(?:[.,]\d{1,5})?)/i
                  : null;
            const labeledQuantity = labelPattern ? labelPattern.exec(line)?.[1] : null;
            if (labeledQuantity) quantity.push(labeledQuantity);
          }
          const amounts = isHours
            ? quantity
            : (fieldKey === "overtime_pay" || fieldKey === "worked_rest_pay")
              ? (line.match(new RegExp("\\bORE\\b\\s+(" + MONEY.source + ")", "i")) || []).slice(1)
              : [...line.matchAll(new RegExp(MONEY.source, "g"))].map(m => m[0]);
          const unique = [...new Set(amounts)];
          const explicitHoursKey = fieldKey === "overtime_pay"
            ? "paid_overtime_hours"
            : fieldKey === "worked_rest_pay" ? "paid_worked_rest_hours" : null;
          if (!unique.length) {
            // "Ore straordinarie 40,50" is handled by the dedicated paid_overtime_hours
            // label below. Emitting it here as well would create duplicate rows and
            // make the monthly comparison reject an otherwise valid confirmation.
            if (explicitHoursKey && explicitHoursKey !== "paid_overtime_hours" && quantity.length === 1) {
              results.push({
                type: "payroll", fieldKey: explicitHoursKey, pageNumber: page.pageNumber,
                sourceExcerpt: line.slice(0, 400), value: quantity[0],
                alternatives: quantity, ambiguous: false
              });
            }
            continue;
          }
          if (["regional_additional_tax", "municipal_additional_tax", "municipal_advance_tax"].includes(fieldKey) && /residuo/i.test(line) && unique.length >= 2) {
            for (const [suffix, value] of [["residual", unique[0]], ["installment", unique[1]]]) {
              results.push({
                type: "payroll", fieldKey: fieldKey + "_" + suffix, pageNumber: page.pageNumber,
                sourceExcerpt: line.slice(0, 400), value, alternatives: [value], ambiguous: false
              });
            }
            continue;
          }
          results.push({
            type: "payroll", fieldKey, pageNumber: page.pageNumber,
            sourceExcerpt: line.slice(0, 400),
            value: unique.length === 1 ? unique[0] : null,
            alternatives: unique,
            ambiguous: unique.length !== 1
          });
          if (explicitHoursKey && quantity.length === 1) {
            results.push({
              type: "payroll", fieldKey: explicitHoursKey, pageNumber: page.pageNumber,
              sourceExcerpt: line.slice(0, 400), value: quantity[0],
              alternatives: quantity, ambiguous: false
            });
          }
        }
      }
    } else if (documentType === "shift_roster") {
      for (const line of lines) {
        const dateMatch = DATE.exec(line);
        const ranges = [...line.matchAll(new RegExp(CLOCKS.source, "gi"))];
        const restDay = /\b(riposo|giorno libero)\b/i.test(line);
        if (!ranges.length && !restDay) continue;
        let date = null;
        if (dateMatch) {
          const day = Number(dateMatch[1]), month = Number(dateMatch[2]);
          const rawYear = dateMatch[3];
          const year = rawYear ? Number(rawYear.length === 2 ? "20" + rawYear : rawYear) : periodYear;
          if (year && validIsoDate(year, month, day)) {
            date = String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
          }
        } else {
          date = resolveWeekdayRow(line, period);
        }
        const shifts = ranges.map(m => ({
          start: m[1].padStart(2, "0") + ":" + m[2],
          end: m[3].padStart(2, "0") + ":" + m[4]
        }));
        results.push({
          type: "shift", pageNumber: page.pageNumber, date, shifts, restDay,
          sourceExcerpt: line.slice(0, 400),
          ambiguous: !date || (!shifts.length && !restDay)
        });
      }
    }
  }
  return results;
}

export function groupLocalCandidates(candidates) {
  return candidates.reduce((groups, candidate) => {
    const key = candidate.type === "shift" ? "turni" : "cedolino";
    (groups[key] ??= []).push(candidate);
    return groups;
  }, {});
}
