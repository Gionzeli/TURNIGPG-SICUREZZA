const MONEY = /(?:\d{1,3}(?:[. ]\d{3})+|\d+)[,.]\d{2,5}/g;

const LABELS = [
  ["net_pay", /netto\s+(?:in\s+)?busta|netto\s+da\s+pagare|netto\s+del\s+cedolino/i],
  // "Minimale" da solo non identifica con certezza la paga base contrattuale.
  ["base_pay", /paga\s+base|retribuzione\s+base|minimo\s+tabellare/i],
  ["seniority_steps", /scatti\s+di\s+anzianit[aà]|numero\s+scatti/i],
  ["overtime_pay", /straordinari(?:o|a|e)?/i],
  ["paid_ordinary_hours", /ore\s+ordinarie/i],
  // In Zucchetti la quantità è quella immediatamente precedente a "ORE";
  // l'importo della competenza è un altro numero sulla stessa riga.
  ["paid_overtime_hours", /straordinari(?:o|a|e)?/i],
  ["night_pay", /notturn(?:o|a|i|e)/i],
  ["sunday_pay", /domenical(?:e|i)/i],
  ["holiday_pay", /festiv(?:o|a|i|e)/i],
  ["leave_hours", /ferie\s+(?:godute|residue|maturate)|ore\s+ferie/i],
  ["permit_hours", /permess(?:i|o)\s+(?:godut[oi]|residu[oi]|maturat[oi])|rol\b/i],
  ["taxable_social_security", /imponibile\s+previdenziale/i],
  ["taxable_tax", /imponibile\s+fiscale/i],
  ["employee_social_security", /contributi?\s+(?:inps|previdenzial[ei])|inps\s+lavorator[ei]/i],
  ["irpef_withholding", /irpef\s+(?:trattenut[ae]|netta)|ritenute?\s+irpef/i],
  ["regional_additional_tax", /addizionale\s+regionale/i],
  ["municipal_additional_tax", /addizionale\s+comunale/i],
  ["provincial_additional_tax", /addizionale\s+provinciale/i],
  ["fifth_assignment", /cessione\s+del\s+quinto|quinto\s+dello\s+stipendio/i],
  ["garnishment", /pignoramento/i],
  ["union_dues", /quota\s+sindacale|trattenuta\s+sindacale/i],
  ["other_withholdings_total", /totale\s+trattenute|trattenute\s+totali/i],
  ["paid_hours_total", /ore\s+(?:ordinarie\s+)?retribuite|totale\s+ore\s+retribuite/i],
  ["paid_night_hours", /ore\s+notturne\s+(?:retribuite|pagate)/i],
  ["paid_sunday_hours", /ore\s+domenicali\s+(?:retribuite|pagate)/i],
  ["paid_holiday_hours", /ore\s+festive\s+(?:retribuite|pagate)/i],
  ["paid_worked_rest_hours", /ore\s+riposo\s+(?:lavorato|lavorate)\s+(?:retribuite|pagate)/i]
];

function excerptAround(text, index, length) {
  return text.slice(Math.max(0, index - 70), Math.min(text.length, index + length + 100)).replace(/\s+/g, " ").trim();
}

export function findPayrollCandidates(pages) {
  const candidates = [];
  for (const page of pages) {
    const text = String(page.text ?? "");
    for (const [fieldKey, labelPattern] of LABELS) {
      labelPattern.lastIndex = 0;
      const match = labelPattern.exec(text);
      if (!match) continue;
      const excerpt = excerptAround(text, match.index, match[0].length);
      const lineStart = text.lastIndexOf("\n", match.index) + 1;
      const lineEnd = text.indexOf("\n", match.index);
      const sourceLine = text.slice(lineStart, lineEnd < 0 ? text.length : lineEnd);
      const paidHours = ["paid_overtime_hours", "paid_ordinary_hours"].includes(fieldKey)
        ? [...sourceLine.matchAll(/(\d{1,3}(?:[. ]\d{3})*[, .]\d{2,5})\s*ORE\b/gi)].map(item => item[1].replace(/ /g, ""))
        : [];
      const amounts = ["paid_overtime_hours", "paid_ordinary_hours"].includes(fieldKey)
        ? paidHours
        : [...excerpt.matchAll(new RegExp(MONEY.source, "g"))].map(item => item[0]);
      const uniqueAmounts = [...new Set(amounts)];
      candidates.push({
        fieldKey,
        pageNumber: page.pageNumber,
        sourceExcerpt: excerpt,
        candidateValue: uniqueAmounts.length === 1 ? uniqueAmounts[0] : null,
        alternatives: uniqueAmounts,
        ambiguous: uniqueAmounts.length !== 1,
        extractionSource: page.source ?? "pdf-text",
        ocrConfidence: page.ocrConfidence ?? null
      });
    }
  }
  return candidates;
}
