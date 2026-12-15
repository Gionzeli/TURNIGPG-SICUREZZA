/**
 * Payslip ledger and reconciliation.
 * Amounts from OCR are observations, not legal conclusions. All fixtures in this repository use synthetic amounts.
 * This module is intentionally pure and has no access to local storage or network services.
 * Tax bases, deductions and benefits are never silently added to payroll totals.
 */

function cents(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value * 100) : null;
  if (typeof value !== "string") return null;
  let s = value.trim().replace(/[€\s]/g, "");
  if (!s) return null;
  if (/^-?\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

const money = n => n == null ? null : Number((n / 100).toFixed(2));
const sumKnown = (items, key) => items.reduce((sum, item) => sum + (item[key] ?? 0), 0);

export function normalizePayrollLine(input = {}, index = 0) {
  const label = String(input.label || "").trim().slice(0, 160);
  if (!label) return { line: null, errors: ["label is required"] };
  const line = {
    id: String(input.id || `line-${index + 1}`).slice(0, 80),
    code: String(input.code || "").slice(0, 30),
    label,
    competenceCents: cents(input.competence),
    withholdingCents: cents(input.withholding),
    adjustmentCents: cents(input.adjustment),
    benefitCents: cents(input.benefit),
    netAdditionCents: cents(input.net_addition),
    taxBaseCents: cents(input.tax_base),
    taxDeductionCents: cents(input.tax_deduction),
    // Preserve the original payslip columns; these are observations, not totals.
    quantity: input.quantity ?? null,
    unit: input.unit ?? null,
    calculationBase: input.base ?? input.calculation_base ?? null,
    rate: input.rate ?? input.aliquota ?? null,
    statistical: input.statistical ?? input.dati_statistici ?? null,
    period: input.period ?? null,
    yearToDate: input.year_to_date ?? input.progressive ?? null,
    sourcePage: input.source_page ?? input.page ?? null,
    sourceLine: input.source_line ?? input.line_number ?? null,
    originalText: String(input.original_text ?? input.raw_text ?? "").slice(0, 2000),
    evidence: String(input.evidence || input.source || "").slice(0, 500)
  };
  return { line, errors: [] };
}

export function reconcilePayslip({ summary = {}, lines = [], lineItemsAreDetailOnly = false, toleranceCents = 1 } = {}) {
  const normalized = lines.map((item, index) => normalizePayrollLine(item, index));
  const invalidLines = normalized.filter(item => item.errors.length);
  const items = normalized.filter(item => item.line).map(item => item.line);
  const totals = {
    grossCompetenceCents: cents(summary.grossCompetence),
    totalWithholdingCents: cents(summary.totalWithholding),
    roundingCents: cents(summary.rounding) ?? 0,
    netPayCents: cents(summary.netPay),
    benefitsCents: cents(summary.benefits)
  };

  const missing = ["grossCompetenceCents", "totalWithholdingCents", "netPayCents"]
    .filter(key => totals[key] === null);
  const arithmetic = missing.length ? {
    status: "incomplete",
    expectedNetCents: null,
    differenceCents: null,
    missing
  } : (() => {
    const netAdditionCents = sumKnown(items, "netAdditionCents");
    const expected = totals.grossCompetenceCents - totals.totalWithholdingCents + totals.roundingCents + netAdditionCents;
    const difference = totals.netPayCents - expected;
    return {
      status: Math.abs(difference) <= Math.max(0, Number(toleranceCents) || 0) ? "balanced" : "mismatch",
      expectedNetCents: expected,
      netAdditionCents: sumKnown(items, "netAdditionCents"),
      differenceCents: difference,
      missing: []
    };
  })();

  const detail = lineItemsAreDetailOnly ? (() => {
    const competence = sumKnown(items, "competenceCents");
    const withholding = sumKnown(items, "withholdingCents");
    const competenceKnown = items.some(item => item.competenceCents !== null);
    const withholdingKnown = items.some(item => item.withholdingCents !== null);
    const competenceDiff = totals.grossCompetenceCents === null || !competenceKnown ? null : competence - totals.grossCompetenceCents;
    const withholdingDiff = totals.totalWithholdingCents === null || !withholdingKnown ? null : withholding - totals.totalWithholdingCents;
    const comparable = competenceDiff !== null || withholdingDiff !== null;
    const mismatch = [competenceDiff, withholdingDiff].some(value => value !== null && Math.abs(value) > Math.max(0, Number(toleranceCents) || 0));
    return {
      status: !comparable ? "incomplete" : mismatch ? "mismatch" : "balanced",
      competenceLinesCents: competenceKnown ? competence : null,
      withholdingLinesCents: withholdingKnown ? withholding : null,
      competenceDifferenceCents: competenceDiff,
      withholdingDifferenceCents: withholdingDiff
    };
  })() : {
    status: "not_checked",
    competenceLinesCents: null,
    withholdingLinesCents: null,
    competenceDifferenceCents: null,
    withholdingDifferenceCents: null
  };

  const duplicateGroups = new Map();
  for (const item of items) {
    const key = [item.code, item.label.toLowerCase(), item.competenceCents, item.withholdingCents, item.adjustmentCents, item.benefitCents].join("|");
    if (!duplicateGroups.has(key)) duplicateGroups.set(key, []);
    duplicateGroups.get(key).push(item.id);
  }
  const possibleDuplicates = [...duplicateGroups.values()].filter(ids => ids.length > 1);

  const status = arithmetic.status === "mismatch" || detail.status === "mismatch"
    ? "attention"
    : arithmetic.status === "balanced" ? "balanced" : "incomplete";

  return {
    status,
    totals: {
      grossCompetence: money(totals.grossCompetenceCents),
      totalWithholding: money(totals.totalWithholdingCents),
      rounding: money(totals.roundingCents),
      netPay: money(totals.netPayCents),
      benefits: money(totals.benefitsCents),
      netAdditions: money(arithmetic.netAdditionCents ?? 0)
    },
    arithmetic: {
      status: arithmetic.status,
      expectedNet: money(arithmetic.expectedNetCents),
      difference: money(arithmetic.differenceCents),
      missing: arithmetic.missing
    },
    detail: {
      ...detail,
      competenceLines: money(detail.competenceLinesCents),
      withholdingLines: money(detail.withholdingLinesCents),
      competenceDifference: money(detail.competenceDifferenceCents),
      withholdingDifference: money(detail.withholdingDifferenceCents)
    },
    nonAdditiveFields: {
      taxBases: items.filter(item => item.taxBaseCents !== null).map(item => ({ id: item.id, amount: money(item.taxBaseCents) })),
      taxDeductions: items.filter(item => item.taxDeductionCents !== null).map(item => ({ id: item.id, amount: money(item.taxDeductionCents) })),
      benefits: items.filter(item => item.benefitCents !== null).map(item => ({ id: item.id, amount: money(item.benefitCents) }))
    },
    possibleDuplicates,
    invalidLineCount: invalidLines.length,
    lineCount: items.length,
    rules: [
      "Il netto viene verificato solo contro i totali ufficiali espliciti del cedolino.",
      "Le basi imponibili e le detrazioni fiscali sono informative e non vengono sommate alle competenze o alle trattenute.",
      "I buoni pasto restano separati e non vengono aggiunti due volte al lordo.",
      "Le righe simili vengono segnalate come possibili duplicati ma non eliminate automaticamente.",
      "Le righe vengono sommate per il confronto solo se il chiamante dichiara che sono esclusivamente righe di dettaglio."
    ]
  };
}
