/**
 * Classifies withholding lines already read from an official payslip.
 * This is a ledger summary, not a tax calculator: it never estimates tax due.
 */
const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

function classify(item) {
  const code = String(item?.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const label = normalize(item?.label);
  if (/buoni pasto|ticket restaurant|ticket pasto|contributo coasco\s*\(?fig\.?\)?/.test(label)) return "non_cash";
  if (/cessione (del )?quinto|cessione salari|trattenuta quinto|delega(?:zione)? di pagamento|pignoramento/.test(label) || /400033/.test(code)) return "salary_assignment";
  if (/ZP9960/.test(code) || /arrotondamento mese precedente|arrotond mese pr/.test(label)) return "prior_month_rounding";
  if (/F03326/.test(code) || /imposta sostitutiva/.test(label)) return "substitute_tax";
  if (/Z00000/.test(code) || /contributo ivs/.test(label)) return "inps";
  if (/Z00055|Z00071|000097/.test(code) || /contributo fis|contributo cigs|contr coasco/.test(label)) return "other_contributions";
  if (/F09110/.test(code) || /add(?:iz(?:ionale)?)?\.?\s*(?:reg(?:ionale)?|regionale)/.test(label) || /addizionale regionale/.test(label)) return "regional";
  if (/F09130|F09134|F09140/.test(code) || /add(?:iz(?:ionale)?)?\.?\s*(?:com(?:unale)?|comunale)/.test(label) || /addizionale comunale/.test(label)) return "municipal";
  if (/add(?:iz(?:ionale)?)?\.?\s*(?:prov(?:inciale)?|provinciale)/.test(label) || /addizionale provinciale/.test(label)) return "provincial";
  if (/\birpef\b|imposta sul reddito/.test(label)) return "irpef";
  if (/\binps\b|contributi previdenziali|contributo previdenziale/.test(label)) return "inps";
  return "other";
}

const cents = value => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value * 100) : null;
  if (typeof value !== "string") return null;
  let normalized = value.trim().replace(/[€\s\u00a0]/g, "");
  if (!normalized) return null;
  if (/^-?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(normalized)) normalized = normalized.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d+,\d{1,2}$/.test(normalized)) normalized = normalized.replace(",", ".");
  else if (!/^-?\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
};

/**
 * Summarizes positive withholding lines and optionally compares their sum to
 * the official payslip withholding total. Zero/negative adjustments are kept
 * visible separately and never silently treated as additional deductions.
 */
export function summarizePayrollWithholdings(lines = [], officialTotal = null) {
  if (!Array.isArray(lines)) throw new TypeError("lines must be an array");
  const groups = Object.fromEntries(["inps","other_contributions","irpef","substitute_tax","regional","municipal","provincial","salary_assignment","prior_month_rounding","other"].map(key => [key, { cents: 0, count: 0, lines: [] }]));
  const nonDeductionAdjustments = [];
  const nonCashItems = [];
  let unreadableWithholdingLineCount = 0;
  let positiveWithholdingLineCount = 0;
  for (const item of lines) {
    if (!item || typeof item !== "object") continue;
    const amountCents = cents(item.withholding);
    if (amountCents === null) {
      if (item.withholding !== null && item.withholding !== undefined && item.withholding !== "") unreadableWithholdingLineCount++;
      continue;
    }
    if (amountCents <= 0) {
      if (amountCents < 0 || item.withholding !== null) {
        nonDeductionAdjustments.push({
          code: String(item.code || ""),
          label: String(item.label || ""),
          amount: amountCents / 100,
          treatment: amountCents < 0 ? "negative_adjustment_not_summed_as_deduction" : "zero_amount"
        });
      }
      continue;
    }
    const key = classify(item);
    if (key === "non_cash") {
      nonCashItems.push({ code: String(item.code || ""), label: String(item.label || ""), amount: amountCents / 100, treatment: "non_cash_or_figurative_not_in_official_cash_withholding_total" });
      continue;
    }
    positiveWithholdingLineCount++;
    groups[key].cents += amountCents;
    groups[key].count++;
    groups[key].lines.push({ code: String(item.code || ""), label: String(item.label || ""), amount: amountCents / 100 });
  }
  const result = {};
  for (const [key, group] of Object.entries(groups)) {
    result[key] = { total: group.cents / 100, count: group.count, lines: group.lines };
  }
  const classifiedCents = Object.values(groups).reduce((sum, group) => sum + group.cents, 0);
  const officialCents = cents(officialTotal);
  result.totalClassified = classifiedCents / 100;
  result.officialTotal = officialCents === null ? null : officialCents / 100;
  result.differenceFromOfficial = officialCents === null ? null : Number(((classifiedCents - officialCents) / 100).toFixed(2));
  result.positiveWithholdingLineCount = positiveWithholdingLineCount;
  result.unreadableWithholdingLineCount = unreadableWithholdingLineCount;
  result.nonDeductionAdjustments = nonDeductionAdjustments;
  result.nonCashItems = nonCashItems;
  result.reconciliationStatus = officialCents === null ? "official_total_missing"
    : positiveWithholdingLineCount === 0 ? "detail_missing"
    : unreadableWithholdingLineCount > 0 ? "detail_incomplete"
    : Math.abs(classifiedCents - officialCents) <= 1 ? "matched" : "detail_difference";
  result.note = "Somma delle sole trattenute positive leggibili nelle righe di dettaglio. Le imposte sostitutive sono separate dall’IRPEF ordinaria. Conguagli negativi e importi zero sono mostrati separatamente, non sommati come trattenute. Il confronto con il totale ufficiale è indicativo: righe mancanti o non riconosciute possono produrre differenze. Non calcola imposte o contributi dovuti.";
  return result;
}
