import { getItalianPublicHolidayInfo } from "./italian-holidays.js";
import { getShiftDurationMinutes } from "./hv17-engine.js";

function parseItalianNumber(value) {
  const normalized = String(value ?? "").replace(/\./g, "").replace(",", ".");
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function firstQuantityCandidate(evidence) {
  const match = String(evidence ?? "").match(/(?:^|\s)(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})(?=\s|$)/);
  return match ? parseItalianNumber(match[1]) : null;
}

function parsePayrollAmount(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = String(value).trim().replace(/[€\\s]/g, "");
  if (/^-?\\d{1,3}(?:\\.\\d{3})+,\\d{1,2}$/.test(raw) || /^-?\\d+,\\d{1,2}$/.test(raw)) {
    return parseItalianNumber(raw);
  }
  if (/^-?\\d{1,3}(?:\\.\\d{3})+$/.test(raw)) return Number(raw.replace(/\\./g, ""));
  if (/^-?\\d+(?:\\.\\d{1,2})?$/.test(raw)) return Number(raw);
  if (/^-?\\d+$/.test(raw)) return Number(raw);
  return null;
}


function payrollQuantityUnit(item, profile) {
  const label = String(item?.label ?? "");
  if (/\(\s*giorni?\s*\)/i.test(label)) return { unit: "days", source: "label" };
  if (/\bore\b/i.test(label)) return { unit: "hours", source: "label" };

  const company = String(profile?.company ?? "").trim().toUpperCase();
  if (company === "G4 VIGILANZA") {
    const code = String(item?.code ?? "").trim();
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
  return { unit: "unknown", source: "not-verified" };
}

function payrollCategory(label) {
  const value = String(label ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  if (/DOMEN\w*[./ ]*\s*(?:\/|E|[- ])\s*FEST|FEST\w*[./ ]*\s*(?:\/|E|[- ])\s*DOMEN/.test(value)) {
    return { category: null, reason: "Voce cumulativa domenicale/festiva: non separabile senza dettaglio aggiuntivo." };
  }
  if (/RIPOSO\s*(?:NON\s*GODUTO|LAVORATO)|LAVORO\s+NEL\s+GIORNO\s+DI\s+RIPOSO/.test(value)) {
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
    const mapping = payrollCategory(label);
    const quantityCandidate = firstQuantityCandidate(item?.evidence);
    const unitInfo = payrollQuantityUnit(item, payrollResult.profile);
    const unit = unitInfo.unit;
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
    const canCompareHours = Boolean(mapping.category && unit === "hours" && quantityCandidate !== null);
    return {
      code: String(item?.code ?? ""),
      label,
      category: mapping.category,
      categoryReason: mapping.reason,
      quantityCandidate,
      quantityUnit: unit,
      quantityUnitSource: unitInfo.source,
      hours: canCompareHours ? quantityCandidate : null,
      amount,
      amountKind: amountSource,
      amountParseStatus: rawAmount === null ? "not-available" : amount === null ? "unparsed" : "parsed",
      evidence: String(item?.evidence ?? ""),
      comparisonStatus: canCompareHours ? "candidate" : "manual-review"
    };
  });

  const unknownPayrollItems = payrollLines.filter(item => !item.category || item.quantityUnit === "unknown");
  const hasIncompleteShift = warnings.some(item => item.source === "lettore turni");
  const hasOverlappingRestHoliday = shifts.some(item => item.manualReview);
  const comparisonReady = payrollLines.length > 0 &&
    payrollLines.every(item => item.category && item.quantityUnit === "hours" && item.hours !== null) &&
    !hasIncompleteShift && !hasOverlappingRestHoliday;

  if (unknownPayrollItems.length) {
    warnings.push({
      reason: "Alcune voci cedolino non hanno una categoria o un'unità ore verificabile; restano visibili e non entrano nel confronto automatico.",
      count: unknownPayrollItems.length,
      source: "lettore cedolino"
    });
  }
  if (!comparisonReady) {
    warnings.push({
      reason: "Il lettore protetto non espone sempre quantità e unità di misura separate. Il confronto ore/cedolino resta sospeso per evitare deduzioni da importi o giorni.",
      source: "contratto dati lettore v3.467"
    });
  }

  return {
    shifts,
    absences,
    payrollLines,
    unknownPayrollItems,
    comparisonReady,
    warnings,
    sourceVersions: { shiftReader: "v3.467", payrollReader: "v3.467" },
    readersMutated: false,
    monetaryComparisonPerformed: false
  };
}
