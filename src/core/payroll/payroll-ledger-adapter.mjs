/**
 * Adapter boundary between the existing local-document-reader parsePayroll()
 * output and the isolated payroll-ledger reconciliation engine.
 * No persistence, network, automatic correction, or deduplication.
 */
import { reconcilePayslip } from "./payroll-ledger.mjs";

const moneyOrNull = value => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return value;
  let raw = value.trim().replace(/[€\s\u00a0]/g, "");
  if (!raw) return null;
  if (/^-?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(raw)) raw = raw.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d+,\d{1,2}$/.test(raw)) raw = raw.replace(",", ".");
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : value;
};

function findSummary(items, labelPattern, field) {
  const item = items.find(row => labelPattern.test(String(row.label || "")));
  return item ? moneyOrNull(item[field]) : null;
}

export function adaptParsedPayroll(parsed = {}) {
  const sourceItems = Array.isArray(parsed.payroll_items) ? parsed.payroll_items : [];
  const summaryLine = item => /^(?:TOTALE COMPETENZE|TOTALE LORDO|TOTALE CONTRIBUTI SOCIALI|TOTALE TRATTENUTE(?:\s+IRPEF(?:\s+T\.?\s*S\.?)?)?|NETTO DEL MESE|NETTO BUSTA(?: ATTUALE)?|ARROTONDAMENTO(?:\s+(?:DEL\s+)?MESE(?:\s+CORRENTE)?)?)$/i.test(String(item?.label || "").trim());
  const detailSourceItems = sourceItems.filter(item => !summaryLine(item));
  const warnings = [];
  const lines = detailSourceItems.map((item, index) => ({
    id: `parser-line-${index + 1}`,
    code: item.code || "",
    label: item.label || "",
    // Keep monetary cells exactly as printed; payroll-ledger normalizes them for arithmetic.
    competence: item.competence ?? null,
    withholding: item.withholding ?? null,
    adjustment: item.adjustment ?? null,
    benefit: item.benefit ?? null,
    net_addition: item.net_addition ?? null,
    tax_base: item.tax_base ?? null,
    tax_deduction: item.tax_deduction ?? null,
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

  const gross = findSummary(sourceItems, /^TOTALE COMPETENZE$/i, "competence")
    ?? findSummary(sourceItems, /^TOTALE LORDO$/i, "competence");
  const withholding = findSummary(sourceItems, /^TOTALE TRATTENUTE$/i, "withholding");
  const netRow = findSummary(sourceItems, /^NETTO DEL MESE$|^NETTO BUSTA(?: ATTUALE)?$/i, "competence");
  const roundingRow = sourceItems.find(item => /^ARROTONDAMENTO(?:\\s+(?:DEL\\s+)?MESE(?:\\s+CORRENTE)?)?$/i.test(String(item.label || "").trim()));
  const roundingValue = moneyOrNull(roundingRow ? (roundingRow.adjustment ?? roundingRow.competence ?? roundingRow.withholding) : null);
  // If the synthetic NETTO row repeats the rounding amount, prefer the
  // parser's independently extracted net total instead of treating cents as net pay.
  const net = netRow !== null && (roundingValue === null || netRow !== roundingValue)
    ? netRow
    : moneyOrNull((parsed.summary || parsed.payrollSummary || {}).netPay ?? (parsed.summary || parsed.payrollSummary || {}).net);
  const rounding = sourceItems.find(item => /^ARROTONDAMENTO(?:\s+(?:DEL\s+)?MESE(?:\s+CORRENTE)?)?$/i.test(String(item.label || "").trim()));
  // The local reader may store official totals in a dedicated summary object
  // instead of synthetic payroll_items rows. Prefer explicit summary values,
  // then fall back to the printed summary rows above.
  const explicitSummary = parsed.summary || parsed.payrollSummary || {};
  const summary = {
    grossCompetence: moneyOrNull(gross ?? explicitSummary.grossCompetence ?? explicitSummary.gross),
    totalWithholding: moneyOrNull(withholding ?? explicitSummary.totalWithholding ?? explicitSummary.withholding),
    netPay: moneyOrNull(net ?? explicitSummary.netPay ?? explicitSummary.net),
    rounding: moneyOrNull(rounding ? (rounding.adjustment ?? rounding.competence ?? rounding.withholding) : explicitSummary.rounding),
    socialContributions: moneyOrNull(explicitSummary.socialContributions ?? explicitSummary.social_contributions),
    irpefWithholding: moneyOrNull(explicitSummary.irpefWithholding ?? explicitSummary.irpef_withholding),
    substituteTaxWithholding: moneyOrNull(explicitSummary.substituteTaxWithholding ?? explicitSummary.substitute_tax_withholding)
  };

  const missingOfficial = ["grossCompetence", "totalWithholding", "netPay"].filter(key => summary[key] === null);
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
