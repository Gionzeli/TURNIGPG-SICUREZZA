/**
 * Adapter boundary between the existing local-document-reader parsePayroll()
 * output and the isolated payroll-ledger reconciliation engine.
 * No persistence, network, automatic correction, or deduplication.
 */
import { reconcilePayslip } from "./payroll-ledger.mjs";

const moneyOrNull = value => value === null || value === undefined || value === "" ? null : value;

function normalizeSummaryLabel(value) {
  return String(value || "")
    .normalize("NFD").replace(/[\\u0300-\\u036f]/g, "")
    .toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim().replace(/\\s+/g, " ");
}

function findSummary(items, labelPattern, field) {
  const item = items.find(row => labelPattern.test(normalizeSummaryLabel(row.label)));
  if (!item) return null;
  const direct = moneyOrNull(item[field]);
  if (direct !== null) return direct;
  // Accept the alternate numeric column only on the same explicitly labelled
  // summary row. Never rebuild official totals from detail lines.
  const alternate = field === "competence" ? "withholding" : "competence";
  return moneyOrNull(item[alternate]);
}

export function adaptParsedPayroll(parsed = {}) {
  const sourceItems = Array.isArray(parsed.payroll_items) ? parsed.payroll_items : [];
  const summaryLine = item => /^(?:TOTALE COMPETENZE|TOTALE LORDO|TOTALE CONTRIBUTI SOCIALI|TOTALE TRATTENUTE(?: IRPEF(?: T S)?)?|TOTALE RITENUTE|TOTALE DEDUZIONI|NETTO DEL MESE|NETTO BUSTA(?: ATTUALE)?|NETTO A PAGARE|TOTALE NETTO|ARROTONDAMENTO(?: (?:DEL )?MESE(?: CORRENTE)?)?)$/.test(normalizeSummaryLabel(item?.label));
  const detailSourceItems = sourceItems.filter(item => !summaryLine(item));
  const warnings = [];
  const lines = detailSourceItems.map((item, index) => ({
    id: `parser-line-${index + 1}`,
    code: item.code || "",
    label: item.label || "",
    competence: moneyOrNull(item.competence),
    withholding: moneyOrNull(item.withholding),
    adjustment: moneyOrNull(item.adjustment),
    benefit: moneyOrNull(item.benefit),
    net_addition: moneyOrNull(item.net_addition),
    tax_base: moneyOrNull(item.tax_base),
    tax_deduction: moneyOrNull(item.tax_deduction),
    // Keep G4/Securpol layout columns verbatim for the payslip mirror.
    quantity: item.quantity ?? item.hours_days ?? item.ore_giorni ?? null,
    unit: item.unit ?? item.unit_of_measure ?? null,
    base: item.base ?? item.calculation_base ?? null,
    rate: item.rate ?? item.aliquota ?? null,
    statistical: item.statistical ?? item.dati_statistici ?? null,
    period: item.period ?? null,
    year_to_date: item.year_to_date ?? item.progressive ?? null,
    // Preserve explicit leave-account balances exactly as printed; never derive missing balances.
    accrued_quantity: item.accrued_quantity ?? item.accrued ?? item.maturato ?? null,
    used_quantity: item.used_quantity ?? item.used ?? item.goduto ?? null,
    opening_balance: item.opening_balance ?? item.initial_balance ?? item.residue_previous ?? null,
    closing_balance: item.closing_balance ?? item.residual ?? item.residuo ?? item.balance ?? null,
    balance_unit: item.balance_unit ?? item.unit ?? item.unit_of_measure ?? null,
    source_page: item.source_page ?? item.page ?? null,
    source_line: item.source_line ?? item.line_number ?? null,
    original_text: item.original_text ?? item.raw_text ?? item.text ?? "",
    evidence: item.evidence || ""
  })).filter(item => item.label);

  if (lines.length !== detailSourceItems.length) warnings.push("Una o più righe di dettaglio del parser senza etichetta sono state escluse dal registro e richiedono revisione.");

  const gross = findSummary(sourceItems, /^(?:TOTALE COMPETENZE|TOTALE LORDO)$/, "competence");
  const withholding = findSummary(sourceItems, /^(?:TOTALE TRATTENUTE|TOTALE RITENUTE|TOTALE DEDUZIONI)$/, "withholding");
  const net = findSummary(sourceItems, /^(?:NETTO DEL MESE|NETTO BUSTA(?: ATTUALE)?|NETTO A PAGARE|TOTALE NETTO)$/, "competence");
  const rounding = sourceItems.find(item => /^ARROTONDAMENTO(?:\s+(?:DEL\s+)?MESE(?:\s+CORRENTE)?)?$/i.test(String(item.label || "").trim()));
  const summary = {
    grossCompetence: gross,
    totalWithholding: withholding,
    netPay: net,
    rounding: rounding ? moneyOrNull(rounding.adjustment) : null
  };

  const missingOfficial = Object.entries(summary).filter(([key, value]) => value === null && key !== "rounding").map(([key]) => key);
  if (missingOfficial.length) warnings.push("Riepilogo ufficiale incompleto: " + missingOfficial.join(", ") + ". Il controllo netto rimane incompleto; non vengono ricostruiti totali dai dettagli.");
  const reconciliation = reconcilePayslip({ summary, lines, lineItemsAreDetailOnly: false });

  return {
    schema: "turnigpg.payroll-ledger-adapter.v1",
    profile: parsed.profile || {},
    values: parsed.values || {},
    lines,
    summary,
    reconciliation,
    warnings: [...warnings, ...(Array.isArray(parsed.warnings) ? parsed.warnings : [])],
    source: "local-document-reader.parsePayroll",
    automaticCorrection: false,
    persistencePerformed: false
  };
}
