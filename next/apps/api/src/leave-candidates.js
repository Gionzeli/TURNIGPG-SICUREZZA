const NUMBER = /-?(?:\d{1,3}(?:[. ]\d{3})+|\d+)(?:[,.]\d{1,5})?/g;

const LEAVE_LABELS = [
  ["vacation_accrued", /ferie.{0,35}(?:maturat[iae]|accreditat[iae])|(?:maturat[iae]|accreditat[iae]).{0,35}ferie/i],
  ["vacation_used", /ferie.{0,35}(?:godut[iae]|utilizzat[iae])|(?:godut[iae]|utilizzat[iae]).{0,35}ferie/i],
  ["vacation_residual", /ferie.{0,35}(?:residu[iae]|rimanent[ie])|(?:residu[iae]|rimanent[ie]).{0,35}ferie/i],
  ["permits_accrued", /permess[io].{0,35}(?:maturat[iae]|accreditat[iae])|(?:maturat[iae]|accreditat[iae]).{0,35}permess[io]/i],
  ["permits_used", /permess[io].{0,35}(?:godut[iae]|utilizzat[iae])|(?:godut[iae]|utilizzat[iae]).{0,35}permess[io]/i],
  ["permits_residual", /permess[io].{0,35}(?:residu[iae]|rimanent[ie])|(?:residu[iae]|rimanent[ie]).{0,35}permess[io]/i],
  ["rol_accrued", /(?:rol|riduzione\s+orario).{0,35}(?:maturat[iae]|accreditat[iae])|(?:maturat[iae]|accreditat[iae]).{0,35}(?:rol|riduzione\s+orario)/i],
  ["rol_used", /(?:rol|riduzione\s+orario).{0,35}(?:godut[iae]|utilizzat[iae])|(?:godut[iae]|utilizzat[iae]).{0,35}(?:rol|riduzione\s+orario)/i],
  ["rol_residual", /(?:rol|riduzione\s+orario).{0,35}(?:residu[iae]|rimanent[ie])|(?:residu[iae]|rimanent[ie]).{0,35}(?:rol|riduzione\s+orario)/i],
  ["ex_holidays_accrued", /ex\s*festivit[aà].{0,35}(?:maturat[iae]|accreditat[iae])|(?:maturat[iae]|accreditat[iae]).{0,35}ex\s*festivit[aà]/i],
  ["ex_holidays_used", /ex\s*festivit[aà].{0,35}(?:godut[iae]|utilizzat[iae])|(?:godut[iae]|utilizzat[iae]).{0,35}ex\s*festivit[aà]/i],
  ["ex_holidays_residual", /ex\s*festivit[aà].{0,35}(?:residu[iae]|rimanent[ie])|(?:residu[iae]|rimanent[ie]).{0,35}ex\s*festivit[aà]/i],
  ["bank_hours_residual", /banca\s+ore.{0,35}(?:residu[iae]|disponibil[ei])|(?:residu[iae]|disponibil[ei]).{0,35}banca\s+ore/i]
];

function findRateiTableCandidates(pages) {
  const layouts = [
    { label: /^ferie\\b/i, keys: ["vacation_accrued", "vacation_used", "vacation_residual"] },
    { label: /^permess[io]\\b/i, keys: ["permits_accrued", "permits_used", "permits_residual"] },
    { label: /^rol\\b/i, keys: ["rol_accrued", "rol_used", "rol_residual"] },
    { label: /^ex\\s*festivit[aà]/i, keys: ["ex_holidays_accrued", "ex_holidays_used", "ex_holidays_residual"] }
  ];
  const result = [];
  const seen = new Set();
  for (const page of pages) {
    const lines = String(page.text ?? "").split(/\\n+/).map(line => line.trim()).filter(Boolean);
    for (let headerIndex = 0; headerIndex < lines.length; headerIndex += 1) {
      const header = lines[headerIndex];
      if (!/(?:maturat|\\bmat\\b)/i.test(header) || !/(?:godut|\\bgod\\b)/i.test(header) ||
          !/(?:saldo|resid|\\bres\\b)/i.test(header)) continue;
      for (let rowIndex = headerIndex; rowIndex <= Math.min(lines.length - 1, headerIndex + 4); rowIndex += 1) {
        const row = lines[rowIndex];
        const layout = layouts.find(item => item.label.test(row)) ||
          (rowIndex === headerIndex ? layouts.find(item => item.label.test(header)) : null);
        if (!layout) continue;
        const values = [...row.matchAll(new RegExp(NUMBER.source, "g"))].map(match => match[0]);
        const hasOpeningBalance = /a\\.?\\s*p\\.?|residuo\\s+ap/i.test(header);
        const needed = hasOpeningBalance ? 4 : 3;
        if (values.length < needed) continue;
        const offset = values.length - needed;
        const selected = values.slice(offset + (hasOpeningBalance ? 1 : 0), offset + needed);
        if (selected.length !== 3) continue;
        const combined = header + " " + row;
        const unit = /\\bGG\\b/i.test(combined) ? "days" : /\\b(?:ore|h)\\b/i.test(combined) ? "hours" : "unknown";
        for (let fieldIndex = 0; fieldIndex < layout.keys.length; fieldIndex += 1) {
          const key = `${page.pageNumber}:${layout.keys[fieldIndex]}`;
          if (seen.has(key)) continue;
          seen.add(key);
          result.push({
            fieldKey: layout.keys[fieldIndex],
            pageNumber: page.pageNumber,
            sourceExcerpt: (header + " " + row).slice(0, 500),
            candidateValue: selected[fieldIndex],
            alternatives: [selected[fieldIndex]],
            unit,
            ambiguous: false,
            extractionSource: page.source ?? "pdf-text",
            ocrConfidence: page.ocrConfidence ?? null
          });
        }
      }
    }
  }
  return result;
}

export function findLeaveCandidates(pages) {
  const candidates = [];
  for (const page of pages) {
    const lines = String(page.text ?? "").split(/\n+/).map(line => line.trim()).filter(Boolean);
    for (const line of lines) {
      for (const [fieldKey, pattern] of LEAVE_LABELS) {
        if (!pattern.test(line)) continue;
        const values = [...line.matchAll(new RegExp(NUMBER.source, "g"))].map(match => match[0]);
        const uniqueValues = [...new Set(values)];
        candidates.push({
          fieldKey,
          pageNumber: page.pageNumber,
          sourceExcerpt: line.slice(0, 500),
          candidateValue: uniqueValues.length === 1 ? uniqueValues[0] : null,
          alternatives: uniqueValues,
          unit: /giorn|\bGG\b/i.test(line) ? "days" : /ore|h\b/i.test(line) ? "hours" : "unknown",
          ambiguous: uniqueValues.length !== 1,
          extractionSource: page.source ?? "pdf-text",
          ocrConfidence: page.ocrConfidence ?? null
        });
      }
    }
  }
  const rateiCandidates = findRateiTableCandidates(pages);
  const rateiKeys = new Set(rateiCandidates.map(candidate => `${candidate.pageNumber}:${candidate.fieldKey}`));
  return [
    ...candidates.filter(candidate => !rateiKeys.has(`${candidate.pageNumber}:${candidate.fieldKey}`)),
    ...rateiCandidates
  ];
}
