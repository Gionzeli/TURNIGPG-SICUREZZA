const MONEY = /(?:\d{1,3}(?:[. ]\d{3})+|\d+)[,.]\d{2,5}(?!\s*%)/g;

const LABELS = [
  ["net_pay", /netto\s+(?:in\s+)?busta|netto\s+da\s+pagare|netto\s+del\s+(?:cedolino|mese)/i],
  // "Minimale" da solo non identifica con certezza la paga base contrattuale.
  ["base_pay", /paga\s+base|retribuzione\s+base|minimo\s+tabellare/i],
  ["seniority_steps", /scatti\s+di\s+anzianit[aà]|numero\s+scatti|\bscatti\b/i],
  ["overtime_pay", /straordinari(?:o|a|e)?|straord\.|straor\./i],
  ["night_pay", /notturn(?:o|a|i|e)|nott\./i],
  ["sunday_pay", /domenical(?:e|i)|domen\./i],
  ["holiday_pay", /festiv(?:o|a|i|e)|fest\./i],
  ["rest_not_taken_pay", /(?:riposo|riposi)\s+non\s+godut[oi]/i],
  ["worked_rest_pay", /(?:^|[\s*])(?:riposo|riposi)\s+lavorat[oi]\s+(?:\d|[€])/i],
  ["leave_hours", /ferie\s+(?:godute|residue|maturate)|ore\s+ferie/i],
  ["permit_hours", /permess(?:i|o)\s+(?:godut[oi]|residu[oi]|maturat[oi])|rol\b/i],
  ["taxable_social_security", /imponibile\s+(?:previdenziale|inps)/i],
  ["employee_social_security", /inps.{0,35}(?:dipendente|lavoratore|c\/dip)|(?:dipendente|lavoratore|c\/dip).{0,35}inps|contributo\s+ivs/i],
  ["employer_social_security", /inps.{0,35}(?:azienda|datore|c\/az)|(?:azienda|datore|c\/az).{0,35}inps/i],
  ["social_security_contributions", /contributi\s+(?:previdenziali|inps|sociali)/i],
  ["taxable_tax", /imponibile\s+fiscale/i],
  ["irpef_gross", /irpef\s+lorda/i],
  ["irpef_net", /irpef\s+netta/i],
  ["substitute_tax_withholding", /imposta\s+sostitutiva|trattenute\s+irpef\s+t\.?s\.?|irpef\s+t\.?s\.?/i],
  ["irpef_withholding", /(?:ritenut[ae]|trattenut[ae])\s+irpef(?!\s+t\.?s\.?)|irpef\s+a\s+debito/i],
  ["tax_deductions", /detrazion(?:e|i)\s+(?:lavoro|imposta|fiscali)|totale\s+detrazion/i],
  ["integrative_treatment", /trattamento\s+integrativo|bonus\s+irpef/i],
  ["regional_additional_tax", /addizionale\s+regionale|addiz\.\s*reg(?:ionale)?\.?/i],
  ["municipal_additional_tax", /addizionale\s+comunale|add(?:iz)?\.\s*com(?:unale)?\.?/i],
  ["provincial_additional_tax", /addizionale\s+provinciale/i],
  ["tfr", /\bt\.?f\.?r\.?\b|trattamento\s+di\s+fine\s+rapporto/i],
  ["fifth_assignment", /cessione\s+(?:del\s+)?quinto|quinto\s+cedibile/i],
  ["garnishment", /pignoramento|trattenuta\s+giudiziaria/i],
  ["union_dues", /quota\s+sindacale|trattenuta\s+sindacale|tratt\.\s*sindacale/i],
  ["other_withholdings_total", /totale\s+trattenute(?!\s+irpef)|trattenute\s+totali/i],
  ["other_withholding_line", /altre\s+trattenute/i],
  ["paid_ordinary_hours", /ore\s+ordinarie(?:\s+(?:retribuite|pagate))?/i],
  ["paid_overtime_hours", /ore\s+straordinarie(?:\s+(?:retribuite|pagate))?/i],
  ["paid_hours_total", /ore\s+(?:ordinarie\s+)?retribuite|totale\s+ore\s+retribuite/i],
  ["paid_night_hours", /ore\s+notturne\s+(?:retribuite|pagate)/i],
  ["paid_sunday_hours", /ore\s+domenicali\s+(?:retribuite|pagate)/i],
  ["paid_holiday_hours", /ore\s+festive\s+(?:retribuite|pagate)/i],
  ["paid_worked_rest_hours", /ore\s+riposo\s+(?:lavorato|lavorate)\s+(?:retribuite|pagate)/i]
];

function excerptAround(text, index, length) {
  return text.slice(Math.max(0, index - 70), Math.min(text.length, index + length + 100)).replace(/\s+/g, " ").trim();
}

export function findPayrollLineCandidates(pages) {
  const candidates = [];
  for (const page of pages) {
    const pageText = String(page.text ?? "");
    const isAttendancePage = /\bGIORNO\b/i.test(pageText) && /(?:GIUSTIFICATIVI|TIMBRATURE)/i.test(pageText);
    const lines = pageText.split(/\n+/).map(line => line.trim()).filter(Boolean);
    const pairedHours = [];
    const pairedPay = [];
    const g4OvertimeRows = [];
    const hasOreGiorniColumn = /ORE\s*\/\s*GIORNI/i.test(pageText);
    // Zucchetti may print both hour labels on one header row and their
    // quantities on the following statistical row. Bind only the two
    // decimal quantities in that adjacent row.
    for (let index = 0; index < lines.length; index += 1) {
      if (!isAttendancePage &&
          ((/paga\s+base/i.test(lines[index]) && /\bscatti\b/i.test(lines[index])) ||
           (/P\.B\.T\.C\./i.test(lines[index]) && /scatti\s+anz/i.test(lines[index])))) {
        for (let next = index + 1; next <= Math.min(lines.length - 1, index + 2); next += 1) {
          const amounts = [...lines[next].matchAll(new RegExp(MONEY.source, "g"))].map(match => match[0]);
          const uniqueAmounts = [...new Set(amounts)];
          if (uniqueAmounts.length === 2) {
            pairedPay.push({ pageNumber: page.pageNumber, sourceExcerpt: (lines[index] + " | " + lines[next]).slice(0, 500),
              basePay: uniqueAmounts[0], seniority: uniqueAmounts[1], extractionSource: page.source ?? "pdf-text",
              ocrConfidence: page.ocrConfidence ?? null });
            break;
          }
        }
      }
      if (!isAttendancePage && hasOreGiorniColumn && /(?:straordinari(?:o|a|e)?|straord\.|straor\.)/i.test(lines[index])) {
        const quantity = lines[index].match(/\b\d{1,2}%\s*(\d{1,3},\d{2})\b/i);
        if (quantity) g4OvertimeRows.push({ line: lines[index], quantity: quantity[1] });
      }
      if (isAttendancePage || !/ore\s+ordinarie/i.test(lines[index]) || !/ore\s+straordinarie/i.test(lines[index])) continue;
      for (let next = index + 1; next <= Math.min(lines.length - 1, index + 2); next += 1) {
        const amounts = [...lines[next].matchAll(new RegExp(MONEY.source, "g"))].map(match => match[0]);
        const uniqueAmounts = [...new Set(amounts)];
        if (uniqueAmounts.length !== 2) continue;
        pairedHours.push({
          pageNumber: page.pageNumber,
          sourceExcerpt: (lines[index] + " | " + lines[next]).slice(0, 500),
          ordinary: uniqueAmounts[0],
          overtime: uniqueAmounts[1],
          extractionSource: page.source ?? "pdf-text",
          ocrConfidence: page.ocrConfidence ?? null
        });
        break;
      }
    }
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const line = lines[lineIndex];
      const matched = LABELS.filter(([key, pattern]) =>
        !(isAttendancePage && ["paid_ordinary_hours", "paid_overtime_hours"].includes(key)) && pattern.test(line)
      );
      const hasSpecificInps = matched.some(([key]) => key === "employee_social_security" || key === "employer_social_security");
      for (const [fieldKey] of matched) {
        if (fieldKey === "social_security_contributions" && hasSpecificInps) continue;
        if (pairedPay.length && ["base_pay", "seniority_steps"].includes(fieldKey) &&
            !new RegExp(MONEY.source, "g").test(line)) continue;
        if ((fieldKey === "paid_ordinary_hours" || fieldKey === "paid_overtime_hours") &&
            pairedHours.length && !new RegExp(MONEY.source, "g").test(line)) continue;
        const quantityBeforeOre = [...line.matchAll(/(\d{1,3}(?:[. ]\d{3})*[, .]\d{2,5})\s*ORE\b/gi)]
          .map(match => match[1].replace(/ /g, ""));
        const isPaidHours = fieldKey === "paid_ordinary_hours" || fieldKey === "paid_overtime_hours";
        const amounts = isPaidHours && quantityBeforeOre.length
          ? quantityBeforeOre
          : [...line.matchAll(new RegExp(MONEY.source, "g"))].map(match => match[0]);
        let uniqueAmounts = [...new Set(amounts)];
        if (["regional_additional_tax", "municipal_additional_tax", "provincial_additional_tax"].includes(fieldKey)) {
          const residual = line.match(/\bResiduo\b\s*((?:\d{1,3}(?:[. ]\d{3})+|\d+)[,.]\d{2,5})/i);
          if (residual) uniqueAmounts = [residual[1]];
        }
        if (fieldKey === "employee_social_security" && /contributo\s+ivs/i.test(line) && uniqueAmounts.length > 1) {
          uniqueAmounts = [uniqueAmounts[uniqueAmounts.length - 1]];
        }
        let sourceExcerpt = line.slice(0, 500);
        const pairedTrailingFields = new Set([
          "net_pay", "social_security_contributions", "irpef_withholding",
          "substitute_tax_withholding", "other_withholdings_total"
        ]);
        if (pairedTrailingFields.has(fieldKey) && uniqueAmounts.length === 0 && lines[lineIndex + 1]) {
          const nextAmounts = [...lines[lineIndex + 1].matchAll(new RegExp(MONEY.source, "g"))].map(match => match[0]);
          if (nextAmounts.length) {
            uniqueAmounts = [nextAmounts[nextAmounts.length - 1]];
            sourceExcerpt = (line + " | " + lines[lineIndex + 1]).slice(0, 500);
          }
        }
        candidates.push({
          fieldKey,
          pageNumber: page.pageNumber,
          sourceExcerpt,
          candidateValue: uniqueAmounts.length === 1 ? uniqueAmounts[0] : null,
          alternatives: uniqueAmounts,
          ambiguous: uniqueAmounts.length !== 1,
          extractionSource: page.source ?? "pdf-text",
          ocrConfidence: page.ocrConfidence ?? null
        });
        // Zucchetti labels this pay item "Straordinario", while its quantity
        // is the numeric column immediately before ORE (not the euro amount).
        const explicitPaidQuantityKey = fieldKey === "overtime_pay"
          ? "paid_overtime_hours"
          : fieldKey === "worked_rest_pay" ? "paid_worked_rest_hours" : null;
        const matchingSummary = explicitPaidQuantityKey === "paid_overtime_hours"
          ? pairedHours.find(pair => pair.pageNumber === page.pageNumber)
          : null;
        const decimalValue = value => {
          const raw = String(value ?? "").trim();
          return Number(raw.includes(",") ? raw.replace(/[.]/g, "").replace(",", ".") : raw);
        };
        const duplicatesSummary = matchingSummary && quantityBeforeOre.length === 1 &&
          Number.isFinite(decimalValue(matchingSummary.overtime)) &&
          decimalValue(matchingSummary.overtime) === decimalValue(quantityBeforeOre[0]);
        if (explicitPaidQuantityKey && quantityBeforeOre.length === 1 && !duplicatesSummary &&
            !candidates.some(item => item.fieldKey === explicitPaidQuantityKey && item.pageNumber === page.pageNumber &&
              item.sourceExcerpt === line.slice(0, 500))) {
          candidates.push({
            fieldKey: explicitPaidQuantityKey,
            pageNumber: page.pageNumber,
            sourceExcerpt: line.slice(0, 500),
            candidateValue: quantityBeforeOre[0],
            alternatives: quantityBeforeOre,
            ambiguous: false,
            extractionSource: page.source ?? "pdf-text",
            ocrConfidence: page.ocrConfidence ?? null
          });
        }
      }
    }
    for (const pair of pairedPay) {
      for (const [fieldKey, candidateValue] of [["base_pay", pair.basePay], ["seniority_steps", pair.seniority]]) {
        candidates.push({ fieldKey, pageNumber: pair.pageNumber, sourceExcerpt: pair.sourceExcerpt,
          candidateValue, alternatives: [candidateValue], ambiguous: false,
          extractionSource: pair.extractionSource, ocrConfidence: pair.ocrConfidence });
      }
    }
    if (g4OvertimeRows.length) {
      const totalMinutes = g4OvertimeRows.reduce((sum, item) => {
        const [hours, minutes] = item.quantity.split(",").map(Number);
        return sum + hours * 60 + minutes;
      }, 0);
      const total = String(Math.floor(totalMinutes / 60)) + "," + String(totalMinutes % 60).padStart(2, "0");
      candidates.push({
        fieldKey: "paid_overtime_hours", pageNumber: page.pageNumber,
        sourceExcerpt: g4OvertimeRows.map(item => item.line).join(" | ").slice(0, 1000),
        candidateValue: total, alternatives: [total], ambiguous: false,
        extractionSource: page.source ?? "pdf-text", ocrConfidence: page.ocrConfidence ?? null
      });
    }
    for (const pair of pairedHours) {
      for (const [fieldKey, candidateValue] of [
        ["paid_ordinary_hours", pair.ordinary],
        ["paid_overtime_hours", pair.overtime]
      ]) {
        candidates.push({
          fieldKey, pageNumber: pair.pageNumber, sourceExcerpt: pair.sourceExcerpt,
          candidateValue, alternatives: [candidateValue], ambiguous: false,
          extractionSource: pair.extractionSource, ocrConfidence: pair.ocrConfidence
        });
      }
    }
  }
  return candidates;
}
