const NUMBER = /-?(?:\d{1,3}(?:[. ]\d{3})+|\d+)(?:[,.]\d{1,5})?/g;

const LEAVE_LABELS = [
  ["vacation_accrued", /ferie.{0,35}(?:maturat[iae]|accreditat[iae])|(?:maturat[iae]|accreditat[iae]).{0,35}ferie/i],
  ["vacation_used", /ferie.{0,35}(?:godut[iae]|utilizzat[iae])|(?:godut[iae]|utilizzat[iae]).{0,35}ferie/i],
  ["vacation_residual", /ferie.{0,35}(?:residu[iae]|rimanent[ie])|(?:residu[iae]|rimanent[ie]).{0,35}ferie/i],
  ["rol_accrued", /(?:rol|riduzione\s+orario).{0,35}(?:maturat[iae]|accreditat[iae])|(?:maturat[iae]|accreditat[iae]).{0,35}(?:rol|riduzione\s+orario)/i],
  ["rol_used", /(?:rol|riduzione\s+orario).{0,35}(?:godut[iae]|utilizzat[iae])|(?:godut[iae]|utilizzat[iae]).{0,35}(?:rol|riduzione\s+orario)/i],
  ["rol_residual", /(?:rol|riduzione\s+orario).{0,35}(?:residu[iae]|rimanent[ie])|(?:residu[iae]|rimanent[ie]).{0,35}(?:rol|riduzione\s+orario)/i],
  ["ex_holidays_accrued", /ex\s*festivit[aà].{0,35}(?:maturat[iae]|accreditat[iae])|(?:maturat[iae]|accreditat[iae]).{0,35}ex\s*festivit[aà]/i],
  ["ex_holidays_used", /ex\s*festivit[aà].{0,35}(?:godut[iae]|utilizzat[iae])|(?:godut[iae]|utilizzat[iae]).{0,35}ex\s*festivit[aà]/i],
  ["ex_holidays_residual", /ex\s*festivit[aà].{0,35}(?:residu[iae]|rimanent[ie])|(?:residu[iae]|rimanent[ie]).{0,35}ex\s*festivit[aà]/i],
  ["bank_hours_residual", /banca\s+ore.{0,35}(?:residu[iae]|disponibil[ei])|(?:residu[iae]|disponibil[ei]).{0,35}banca\s+ore/i]
];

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
          unit: /giorn/i.test(line) ? "days" : /ore|h\b/i.test(line) ? "hours" : "unknown",
          ambiguous: uniqueValues.length !== 1,
          extractionSource: page.source ?? "pdf-text",
          ocrConfidence: page.ocrConfidence ?? null
        });
      }
    }
  }
  return candidates;
}
