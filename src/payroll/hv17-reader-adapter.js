import { getItalianPublicHolidayInfo } from "./italian-holidays.js";
import { getShiftDurationMinutes } from "./hv17-engine.js";
import { buildPayrollLedger } from "./payroll-ledger.js";

function parseItalianNumber(value) {
  const normalized = String(value ?? "").replace(/\./g, "").replace(",", ".");
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function quantityFromEvidence(evidence) {
  const match = String(evidence ?? "").match(/(?:^|\s)(\d+(?:[.,]\d+)?)\s*(ORE|GG|GIORNI|MESE)(?=\s|$)/i);
  if (!match) return { value: null, unit: "unknown", source: "no-explicit-unit" };
  const unitToken = match[2].toUpperCase();
  return {
    value: parseItalianNumber(match[1]),
    unit: unitToken === "ORE" ? "hours" : unitToken === "MESE" ? "months" : "days",
    source: "explicit-evidence-unit"
  };
}

function firstQuantityCandidate(evidence) {
  const match = String(evidence ?? "").match(/(?:^|\s)(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})(?=\s|$)/);
  return match ? parseItalianNumber(match[1]) : null;
}

function verifiedSecurpolIvsEvidence(item, profile, parsedAmount) {
  if (String(profile?.company ?? "").trim().toUpperCase() !== "SECURPOL SPA") return null;
  if (String(item?.code ?? "").trim() !== "Z00000") return null;
  if (!/^CONTRIBUTO IVS$/i.test(String(item?.label ?? "").trim())) return null;
  const evidence = String(item?.evidence ?? "");
  const match = evidence.match(/CONTRIBUTO IVS\s+([\d.]+,\d{2})\s+([\d,]+)%\s+([\d.]+,\d{2})/i);
  if (!match) return null;
  const contributionBase = parseItalianNumber(match[1]);
  const printedRate = parseItalianNumber(match[2]);
  const printedAmount = parseItalianNumber(match[3]);
  if (![contributionBase, printedRate, printedAmount].every(Number.isFinite) ||
      contributionBase <= 0 || printedRate <= 0 || printedRate > 100 ||
      parsedAmount === null || Math.abs(printedAmount - Math.abs(parsedAmount)) > 0.01) return null;
  return {
    base: contributionBase,
    rate: printedRate,
    source: "SECURPOL-ZUCCHETTI-IVS-explicit-evidence-v1"
  };
}

function parseOptionalPayrollNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  return parsePayrollAmount(value);
}

function parsePayrollAmount(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const source = String(value).trim().replace(/[€\s]/g, "");
  const parenthesized = /^\(.*\)$/.test(source);
  const raw = parenthesized ? source.slice(1, -1) : source;
  let parsed = null;
  if (/^-?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(raw) || /^-?\d+,\d{1,2}$/.test(raw)) {
    parsed = parseItalianNumber(raw);
  } else if (/^-?\d{1,3}(?:\.\d{3})+$/.test(raw)) {
    parsed = Number(raw.replace(/\./g, ""));
  } else if (/^-?\d+(?:\.\d{1,2})?$/.test(raw) || /^-?\d+$/.test(raw)) {
    parsed = Number(raw);
  }
  if (!Number.isFinite(parsed)) return null;
  // Parentheses are a conventional accounting negative sign; never discard it.
  return parenthesized ? -Math.abs(parsed) : parsed;
}


function payrollQuantityUnit(item, profile) {
  const label = String(item?.label ?? "");
  const company = String(profile?.company ?? "").trim().toUpperCase();
  const code = String(item?.code ?? "").trim();

  if (company === "SECURPOL SPA") {
    const rows = {
      "Z00001": { pattern: /^RETRIBUZIONE$/i, unit: "days" },
      "Z00250": { pattern: /^FERIE GODUTE$/i, unit: "days" },
      "Z40030": { pattern: /^STRAORDINARIO 30%$/i, unit: "hours" },
      "000293": { pattern: /^IND\.?LAV\.?DOMENICA$/i, unit: "hours" },
      "001226": { pattern: /^BUONI PASTO CIT BARI BAT$/i, unit: "days" },
      "001367": { pattern: /^RIPOSI NON GODUTI 40%$/i, unit: "days" },
      "004095": { pattern: /^PIANT\.?FISSO DIURNO$/i, unit: "days" },
      "004096": { pattern: /^IND\.?LAV\.?NOTT\.? \(SNPF\)$/i, unit: "days" },
      "004101": { pattern: /^CONTRIBUTO COASCO \(FIG\.\)$/i, unit: "months" },
      "Z00000": { pattern: /^CONTRIBUTO IVS$/i, unit: "unknown" },
      "Z00055": { pattern: /^FIS D\.LGS\.148\/2015 OLTRE 15DIP$/i, unit: "unknown" },
      "Z00071": { pattern: /^CONTRIBUTO CIGS$/i, unit: "unknown" },
      "000097": { pattern: /^CONTR COASCO$/i, unit: "unknown" }
    };
    const rule = rows[code];
    if (rule?.pattern.test(label)) return { unit: rule.unit, source: "SECURPOL-ZUCCHETTI-sample-v1" };
  }

  if (company === "G4 VIGILANZA") {
    const g4Rows = {
      "8002": { pattern: /^LAVORO ORDINARIO\s*\(giorni\)$/i, unit: "days" },
      "8016": { pattern: /^STRAOR\.\s*DOMEN\.\/FEST\.\s*50%$/i, unit: "hours" },
      "8034": { pattern: /^LAV\.DOMEN\.\s*solo magg\.\s*15%$/i, unit: "hours" },
      "8019": { pattern: /^LAV\.\s*STRAORD\.\s*NOTT\.35%$/i, unit: "hours" },
      "866": { pattern: /^INDENNITA'\s*SESTO GIORNO$/i, unit: "days" },
      "8025": { pattern: /^LAVORO STRAORD\.\s*25%$/i, unit: "hours" }
    };
    const rule = g4Rows[code];
    if (rule?.pattern.test(label)) return { unit: rule.unit, source: "G4-layout-sample-v1" };
  }

  if (/\(\s*giorni?\s*\)/i.test(label)) return { unit: "days", source: "label" };
  if (/\bore\b/i.test(label)) return { unit: "hours", source: "label" };
  return { unit: "unknown", source: "not-verified" };
}

function securpolAccountingMapping(item, profile) {
  if (String(profile?.company ?? "").trim().toUpperCase() !== "SECURPOL SPA") return null;
  const code = String(item?.code ?? "").trim();
  const label = String(item?.label ?? "");
  const rows = {
    "Z00001": { pattern: /^RETRIBUZIONE$/i, role: "ordinary-pay", accountingCategory: "competence" },
    "Z00250": { pattern: /^FERIE GODUTE$/i, role: "vacation-paid", accountingCategory: "competence" },
    "Z40030": { pattern: /^STRAORDINARIO 30%$/i, role: "overtime-30", accountingCategory: "competence" },
    "000293": { pattern: /^IND\.?LAV\.?DOMENICA$/i, role: "sunday-work-allowance", accountingCategory: "competence" },
    "001226": { pattern: /^BUONI PASTO CIT BARI BAT$/i, role: "meal-voucher", accountingCategory: "benefit" },
    "001367": { pattern: /^RIPOSI NON GODUTI 40%$/i, role: "weekly-rest-not-recovered-40", accountingCategory: "competence" },
    "004095": { pattern: /^PIANT\.?FISSO DIURNO$/i, role: "fixed-day-post-allowance", accountingCategory: "competence" },
    "004096": { pattern: /^IND\.?LAV\.?NOTT\.? \(SNPF\)$/i, role: "night-work-allowance-snpf", accountingCategory: "competence" },
    "004101": { pattern: /^CONTRIBUTO COASCO \(FIG\.\)$/i, role: "coasco-figurative", accountingCategory: "informational" },
    "400033": { pattern: /^CESSIONE SALARI$/i, role: "salary-assignment", accountingCategory: "withholding" },
    "ZP9960": { pattern: /^ARROTOND\. MESE PR\.$/i, role: "previous-month-rounding", accountingCategory: "rounding" },
    "ZPS000": { pattern: /^TRATTENUTA SINDACALE$/i, role: "union-dues", accountingCategory: "withholding" },
    "000729": { pattern: /^FONDO ASSI(?:S)?TENZA SANITARIA$/i, role: "employer-health-fund", accountingCategory: "employer-contribution" },
    "Z00000": { pattern: /^CONTRIBUTO IVS$/i, role: "ivs-employee-contribution", accountingCategory: "employee-social-contribution" },
    "Z00055": { pattern: /^FIS D\.LGS\.148\/2015 OLTRE 15DIP$/i, role: "fis-contribution", accountingCategory: "social-contribution-review" },
    "Z00071": { pattern: /^CONTRIBUTO CIGS$/i, role: "cigs-contribution", accountingCategory: "social-contribution-review" },
    "000097": { pattern: /^CONTR COASCO$/i, role: "coasco-contribution-review", accountingCategory: "social-contribution-review" },
    "F02000": { pattern: /^IMPONIBILE IRPEF$/i, role: "income-taxable-base", accountingCategory: "tax-base" },
    "F02010": { pattern: /^IRPEF LORDA$/i, role: "gross-irpef", accountingCategory: "tax" },
    "F02500": { pattern: /^DETRAZIONI LAV\.DIP\.$/i, role: "employee-tax-deduction", accountingCategory: "tax-deduction" },
    "F02801": { pattern: /^ULTERIORE DETRAZIONE L\.207\/24$/i, role: "additional-tax-deduction", accountingCategory: "tax-deduction" },
    "F03020": { pattern: /^RITENUTE IRPEF$/i, role: "net-irpef-withheld", accountingCategory: "withholding" },
    "F03321": { pattern: /^IMPONIBILE MAGG\/IND\. L\.199\/25 C10$/i, role: "substitute-tax-base", accountingCategory: "tax-base" },
    "F03326": { pattern: /^IMPOSTA SOSTITUTIVA L\.199\/25 C10$/i, role: "substitute-tax", accountingCategory: "tax" },
    "F09110": { pattern: /^ADDIZIONALE REGIONALE$/i, role: "regional-additional-tax", accountingCategory: "withholding" },
    "F09130": { pattern: /^ADDIZIONALE COMUNALE$/i, role: "municipal-additional-tax", accountingCategory: "withholding" }
  };
  const rule = rows[code];
  return rule?.pattern.test(label) ? rule : null;
}


function verifiedSecurpolPrintedUnitRate(item, profile, parsedAmount) {
  if (String(profile?.company ?? "").trim().toUpperCase() !== "SECURPOL SPA") return null;
  const code = String(item?.code ?? "").trim();
  const label = String(item?.label ?? "").trim();
  const supported = {
    "Z00001": /^RETRIBUZIONE$/i,
    "Z00250": /^FERIE GODUTE$/i,
    "Z40030": /^STRAORDINARIO 30%$/i,
    "000293": /^IND\.?LAV\.?DOMENICA$/i,
    "001226": /^BUONI PASTO CIT BARI BAT$/i,
    "001367": /^RIPOSI NON GODUTI 40%$/i,
    "004095": /^PIANT\.?FISSO DIURNO$/i,
    "004096": /^IND\.?LAV\.?NOTT\.? \(SNPF\)$/i
  };
  if (!supported[code]?.test(label)) return null;
  const evidence = String(item?.evidence ?? "").trim();
  const prefix = (code + " " + label).toUpperCase().replace(/\s+/g, " ");
  if (!evidence.toUpperCase().replace(/\s+/g, " ").startsWith(prefix + " ")) return null;
  const match = /(?:^|\s)(\d{1,3}(?:\.\d{3})*,\d{2,5}|\d+,\d{2,5})\s+(\d+(?:,\d{1,5})?)\s+(ORE|GG|GIORNI|MESE)\s+(\(?-?\d{1,3}(?:\.\d{3})*,\d{2}\)?|\(?-?\d+,\d{2}\)?)$/i.exec(evidence);
  if (!match) return null;
  const unitRate = parseItalianNumber(match[1]);
  const quantity = parseItalianNumber(match[2]);
  const quantityUnit = /^(ORE)$/i.test(match[3]) ? "hours" : /^(MESE)$/i.test(match[3]) ? "months" : "days";
  const printedEvidenceAmount = parsePayrollAmount(match[4]);
  if (![unitRate, quantity, printedEvidenceAmount, parsedAmount].every(Number.isFinite) || unitRate < 0 || quantity < 0) return null;
  const amountMatches = Math.abs(Math.abs(printedEvidenceAmount) - Math.abs(parsedAmount)) <= 0.01;
  return { unitRate: amountMatches ? unitRate : null, quantity, quantityUnit, amount: printedEvidenceAmount, amountMatches, source: "SECURPOL-ZUCCHETTI-exact-line-evidence-v1" };
}
function verifiedG4PrintedUnitRate(item, profile, parsedAmount) {
  if (String(profile?.company ?? "").trim().toUpperCase() !== "G4 VIGILANZA") return null;
  const code = String(item?.code ?? "").trim();
  const label = String(item?.label ?? "").trim();
  const supported = {
    "8002": /^LAVORO ORDINARIO\s*\(giorni\)$/i,
    "8016": /^STRAOR\.\s*DOMEN\.\/FEST\.\s*50%$/i,
    "8034": /^LAV\.DOMEN\.\s*solo magg\.\s*15%$/i,
    "8019": /^LAV\.\s*STRAORD\.\s*NOTT\.35%$/i,
    "866": /^INDENNITA'\s*SESTO GIORNO$/i,
    "8025": /^LAVORO STRAORD\.\s*25%$/i
  };
  if (!supported[code]?.test(label)) return null;
  const evidence = String(item?.evidence ?? "").trim();
  const prefix = (code + " " + label).toUpperCase().replace(/\s+/g, " ");
  if (!evidence.toUpperCase().replace(/\s+/g, " ").startsWith(prefix + " ")) return null;
  const match = /(?:^|\s)(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\s+(\d{1,3}(?:\.\d{3})*,\d{2,5}|\d+,\d{2,5})\s+(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})$/.exec(evidence);
  if (!match) return null;
  const quantity = parsePayrollAmount(match[1]);
  const unitRate = parseItalianNumber(match[2]);
  const printedEvidenceAmount = parsePayrollAmount(match[3]);
  if (![quantity, unitRate, printedEvidenceAmount, parsedAmount].every(Number.isFinite) || quantity < 0 || unitRate < 0 || Math.abs(printedEvidenceAmount - Math.abs(parsedAmount)) > 0.01) return null;
  return { quantity, unitRate, amount: printedEvidenceAmount, source: "G4-exact-line-evidence-v1" };
}
function g4AccountingMapping(item, profile) {
  if (String(profile?.company ?? "").trim().toUpperCase() !== "G4 VIGILANZA") return null;
  const code = String(item?.code ?? "").trim();
  const label = String(item?.label ?? "");
  const rows = {
    "8002": { pattern: /^LAVORO ORDINARIO\s*\(giorni\)$/i, role: "ordinary-pay-days", accountingCategory: "competence" },
    "8016": { pattern: /^STRAOR\.\s*DOMEN\.\/FEST\.\s*50%$/i, role: "sunday-holiday-premium-50", accountingCategory: "competence" },
    "8034": { pattern: /^LAV\.DOMEN\.\s*solo magg\.\s*15%$/i, role: "sunday-premium-15", accountingCategory: "competence" },
    "8019": { pattern: /^LAV\.\s*STRAORD\.\s*NOTT\.35%$/i, role: "night-overtime-35", accountingCategory: "competence" },
    "866": { pattern: /^INDENNITA'\s*SESTO GIORNO$/i, role: "sixth-day-allowance", accountingCategory: "competence" },
    "8025": { pattern: /^LAVORO STRAORD\.\s*25%$/i, role: "overtime-25", accountingCategory: "competence" },
    "173": { pattern: /^QUATTORDICESIMA RES\.MESE$/i, role: "fourteenth-month-accrual", accountingCategory: "informational" },
    "9191": { pattern: /^QUOTA TFR MESE INPS$/i, role: "monthly-tfr-accrual", accountingCategory: "informational" },
    "9824": { pattern: /^SOMMA ART\.1 C\.4 L\.207\/24$/i, role: "statutory-additional-sum", accountingCategory: "benefit" },
    "9117": { pattern: /^RATA ADDIZ\.REGIONALE A\.P\.$/i, role: "regional-additional-tax-prior-year", accountingCategory: "withholding" },
    "9119": { pattern: /^RATA ADD\.COMUNALE A\.P\.$/i, role: "municipal-additional-tax-prior-year", accountingCategory: "withholding" },
    "9835": { pattern: /^INCREM\. ASSOG\.5% L\.199\/25$/i, role: "substitute-tax-increase-base", accountingCategory: "tax-base" },
    "9837": { pattern: /^IMPONIBILE 5% L\.199\/25$/i, role: "substitute-taxable-base-5", accountingCategory: "tax-base" },
    "9838": { pattern: /^IMPOSTA SOST\. 5% L\.199\/25$/i, role: "substitute-tax-5", accountingCategory: "tax" },
    "9999": { pattern: /^CTR C\/AZIE FASIV antic\. f$/i, role: "fasiv-employer-contribution", accountingCategory: "employer-contribution" }
  };
  const rule = rows[code];
  return rule?.pattern.test(label) ? rule : null;
}

function payrollCategory(label) {
  const value = String(label ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  if (/DOMEN\w*[./ ]*\s*(?:\/|E|[- ])\s*FEST|FEST\w*[./ ]*\s*(?:\/|E|[- ])\s*DOMEN/.test(value)) {
    return { category: null, reason: "Voce cumulativa domenicale/festiva: non separabile senza dettaglio aggiuntivo." };
  }
  if (/RIPOS[OI]\s*(?:NON\s*GODUT[OI]|LAVORAT[OI])|LAVORO\s+NEL\s+GIORNO\s+DI\s+RIPOSO/.test(value)) {
    return { category: "rest", reason: null };
  }
  if (/NOTT|NOTTURNO/.test(value)) return { category: "night", reason: null };
  if (/LAV\.?\s*DOMEN|LAVORO\s*DOMEN|DOMENICA/.test(value)) return { category: "sunday", reason: null };
  if (/LAVORO\s+FESTIVO|LAV\.?\s*FEST|FESTIVITA/.test(value)) return { category: "holiday", reason: null };
  if (/LAVORO\s+ORDINARIO/.test(value)) return { category: "ordinary", reason: null };
  return { category: null, reason: "Descrizione non associata a una categoria ore verificata." };
}

/**
 * Conservative bridge from the frozen v3.467 PDF reader output to the HV17
 * engine. It never mutates reader results and never invents missing quantities.
 */
export function adaptHv17ReaderResults({
  shiftResult,
  payrollResult,
  weeklyRestDates = [],
  patronSaintDate = null
}) {
  if (!shiftResult || !Array.isArray(shiftResult.shifts)) {
    throw new TypeError("Risultato lettore turni non valido");
  }
  if (!payrollResult || !Array.isArray(payrollResult.payroll_items)) {
    throw new TypeError("Risultato lettore cedolino non valido");
  }
  if (!Array.isArray(weeklyRestDates) || weeklyRestDates.some(date => !/^\d{4}-\d{2}-\d{2}$/.test(String(date)))) {
    throw new TypeError("Date di riposo settimanale non valide");
  }

  const restDates = new Set(weeklyRestDates);
  const shifts = [];
  const absences = [];
  const warnings = [];

  for (const row of shiftResult.shifts) {
    const date = String(row?.date ?? "");
    const type = String(row?.type ?? "");
    if (type !== "turno") {
      absences.push({
        date,
        type,
        post: String(row?.post ?? ""),
        source: "lettore turni"
      });
      continue;
    }
    if (!row.start_time || !row.end_time || !row.post) {
      warnings.push({ date, reason: "Turno incompleto: orario o postazione mancante.", source: "lettore turni" });
      continue;
    }

    const holiday = getItalianPublicHolidayInfo(date, { patronSaintDate });
    const isWeeklyRest = restDates.has(date);
    const kind = isWeeklyRest ? "rest" : holiday.isPublicHoliday ? "holiday" : "ordinary";
    const durationMinutes = getShiftDurationMinutes(row.start_time, row.end_time);
    shifts.push({
      date,
      startTime: row.start_time,
      endTime: row.end_time,
      post: String(row.post),
      kind,
      isSunday: holiday.isSunday,
      isPublicHoliday: holiday.isPublicHoliday,
      weeklyRestDate: isWeeklyRest,
      fourthNovemberContractLeave: holiday.isFourthNovemberContractLeave,
      durationMinutes,
      manualReview: isWeeklyRest && holiday.isPublicHoliday
    });
    if (isWeeklyRest && holiday.isPublicHoliday) {
      warnings.push({
        date,
        reason: "Il riposo settimanale coincide con una festività: verificare il trattamento cumulativo.",
        source: "calendario + riposi dichiarati"
      });
    }
    if (holiday.isFourthNovemberContractLeave) {
      warnings.push({
        date,
        reason: "Il 4 novembre è una causale contrattuale separata, non una festività nazionale automatica.",
        source: "calendario HV17"
      });
    }
  }

  const payrollLines = payrollResult.payroll_items.map(item => {
    const label = String(item?.label ?? "");
    const specificMapping = securpolAccountingMapping(item, payrollResult.profile) ?? g4AccountingMapping(item, payrollResult.profile);
    const mapping = payrollCategory(label);
    const quantityInfo = quantityFromEvidence(item?.evidence);
    const explicitQuantity = parseOptionalPayrollNumber(item?.quantity);
    const explicitUnitToken = String(item?.unit ?? "").trim().toUpperCase();
    const explicitUnit = explicitUnitToken === "ORE" ? "hours"
      : ["GG", "GIORNO", "GIORNI"].includes(explicitUnitToken) ? "days"
        : explicitUnitToken === "MESE" ? "months" : "unknown";
    const unitInfo = payrollQuantityUnit(item, payrollResult.profile);
    const unit = explicitUnit !== "unknown" ? explicitUnit
      : unitInfo.unit === "unknown" && quantityInfo.unit !== "unknown" ? quantityInfo.unit : unitInfo.unit;
    // G4 legacy layout has no printed unit token on these exact, verified rows:
    // only there may the first numeric column be used as quantity.
    const quantityCandidateBase = explicitQuantity ?? quantityInfo.value ?? null;
    const amountSource = item?.competence !== null && item?.competence !== undefined
      ? "competence"
      : item?.withholding !== null && item?.withholding !== undefined
        ? "withholding"
        : item?.tax_base !== null && item?.tax_base !== undefined
          ? "tax_base"
          : item?.benefit !== null && item?.benefit !== undefined
            ? "benefit"
            : "not-available";
    const rawAmount = amountSource === "competence" ? item.competence
      : amountSource === "withholding" ? item.withholding
        : amountSource === "tax_base" ? item.tax_base
          : amountSource === "benefit" ? item.benefit : null;
    const amount = parsePayrollAmount(rawAmount);
    // Keep base and rate only when the protected reader supplies dedicated fields.
    // Never infer them from the order of numbers in OCR evidence.
    const rawBase = item?.base ?? item?.calculation_base ?? null;
    const rawRate = item?.rate ?? item?.percentage ?? null;
    const printedIvs = verifiedSecurpolIvsEvidence(item, payrollResult.profile, amount);
    const printedSecurpolLine = verifiedSecurpolPrintedUnitRate(item, payrollResult.profile, amount);
    const printedG4Line = verifiedG4PrintedUnitRate(item, payrollResult.profile, amount);
    const quantityCandidate = quantityCandidateBase ?? printedSecurpolLine?.quantity ?? printedG4Line?.quantity ?? null;
    const base = parseOptionalPayrollNumber(rawBase) ?? printedIvs?.base ?? null;
    const rate = parseOptionalPayrollNumber(rawRate) ?? printedIvs?.rate ?? null;
    const unitRate = printedSecurpolLine?.unitRate ?? printedG4Line?.unitRate ?? null;
    const unitRateSource = printedSecurpolLine?.amountMatches || printedG4Line ? (printedSecurpolLine?.source ?? printedG4Line?.source) : "not-available";
    const baseSource = rawBase !== null && rawBase !== undefined && rawBase !== ""
      ? "reader-explicit-field" : printedIvs ? printedIvs.source : "not-available";
    const rateSource = rawRate !== null && rawRate !== undefined && rawRate !== ""
      ? "reader-explicit-field" : printedIvs ? printedIvs.source : "not-available";
    const hoursComparisonCategory = ["night-overtime-35", "overtime-25", "sunday-holiday-premium-50", "sixth-day-allowance"].includes(specificMapping?.role)
      ? null
      : mapping.category;
    const canReadHours = Boolean(mapping.category && unit === "hours" && quantityCandidate !== null);
    return {
      code: String(item?.code ?? ""),
      label,
      category: mapping.category,
      hoursComparisonCategory,
      categoryReason: mapping.reason,
      accountingCategory: specificMapping?.accountingCategory ?? null,
      payrollRole: specificMapping?.role ?? null,
      mappingStatus: specificMapping ? "verified-sample" : "unmapped",
      quantityCandidate,
      quantity: quantityCandidate,
      quantityUnit: unit,
      base,
      baseRaw: rawBase,
      baseSource,
      rate,
      rateRaw: rawRate,
      rateSource,
      unitRate,
      unitRateSource,
      calculation: printedSecurpolLine?.amountMatches ? { mode: "unit-rate", quantityUnit: printedSecurpolLine.quantityUnit, base: printedSecurpolLine.unitRate, quantity: printedSecurpolLine.quantity, ratePercent: 0, unitRate: printedSecurpolLine.unitRate } : printedG4Line ? { mode: "unit-rate", quantityUnit: unit, base: printedG4Line.unitRate, quantity: printedG4Line.quantity, ratePercent: 0, unitRate: printedG4Line.unitRate } : item?.calculation && typeof item.calculation === "object" ? {
        mode: item.calculation.mode ?? null,
        quantityUnit: item.calculation.quantityUnit ?? null,
        base: parseOptionalPayrollNumber(item.calculation.base),
        quantity: parseOptionalPayrollNumber(item.calculation.quantity),
        ratePercent: parseOptionalPayrollNumber(item.calculation.ratePercent)
      } : null,
      quantityUnitSource: explicitUnit !== "unknown" ? "reader-explicit-unit" : unitInfo.unit !== "unknown" ? unitInfo.source : quantityInfo.source,
      hours: canReadHours ? quantityCandidate : null,
      amount,
      amountKind: amountSource,
      accountingType: specificMapping?.accountingCategory ?? amountSource,
      amountParseStatus: rawAmount === null ? "not-available" : amount === null ? "unparsed" : "parsed",
      evidence: String(item?.evidence ?? ""),
      comparisonStatus: hoursComparisonCategory && canReadHours ? "candidate" : "manual-review"
    };
  });

  const unknownPayrollItems = payrollLines.filter(item =>
    (!item.category && !item.payrollRole) || (item.quantityUnit === "unknown" && !item.payrollRole)
  );
  const hoursComparisonExcludedItems = payrollLines.filter(item =>
    item.payrollRole && (item.hoursComparisonCategory === null || item.quantityUnit !== "hours" || item.hours === null)
  ).map(item => ({
    code: item.code,
    label: item.label,
    role: item.payrollRole,
    quantity: item.quantity,
    quantityUnit: item.quantityUnit,
    category: item.hoursComparisonCategory,
    reason: item.hoursComparisonCategory === null
      ? "Voce economica riconosciuta ma non associata a una categoria oraria confrontabile."
      : item.quantityUnit !== "hours"
        ? "Quantità espressa in giorni o unità non oraria: non confrontata con le ore dei turni."
        : "Quantità oraria non disponibile."
  }));
  const hasIncompleteShift = warnings.some(item => item.source === "lettore turni");
  const hasOverlappingRestHoliday = shifts.some(item => item.manualReview);
  const comparisonEligibleLines = payrollLines.filter(item => item.category !== null);
  const comparisonReady = comparisonEligibleLines.length > 0 &&
    comparisonEligibleLines.every(item => item.quantityUnit === "hours" && item.hours !== null) &&
    unknownPayrollItems.length === 0 &&
    !hasIncompleteShift && !hasOverlappingRestHoliday;

  if (hoursComparisonExcludedItems.length) {
    warnings.push({
      reason: "Alcune voci economiche riconosciute non sono confrontabili direttamente con le ore dei turni; restano elencate separatamente e non sono considerate corrispondenze o errori.",
      count: hoursComparisonExcludedItems.length,
      source: "voci cedolino non confrontabili per unità/categoria"
    });
  }
  if (unknownPayrollItems.length) {
    warnings.push({
      reason: "Alcune voci cedolino non hanno una categoria o un'unità ore verificabile; restano visibili e non entrano nel confronto automatico.",
      count: unknownPayrollItems.length,
      source: "lettore cedolino"
    });
  }
  if (!comparisonReady) {
    warnings.push({
      reason: "Il confronto usa soltanto voci con categoria e quantità oraria esplicite; importi, giorni e voci non mappate restano fuori per evitare deduzioni improprie.",
      source: "contratto dati lettore v3.467"
    });
  }

  return {
    shifts,
    absences,
    payrollLines,
    payrollLedger: buildPayrollLedger(payrollLines),
    unknownPayrollItems,
    hoursComparisonExcludedItems,
    comparisonReady,
    comparisonEligibleLines: comparisonEligibleLines.length,
    warnings,
    sourceVersions: { shiftReader: "v3.467", payrollReader: "v3.467" },
    readersMutated: false,
    monetaryComparisonPerformed: false
  };
}
