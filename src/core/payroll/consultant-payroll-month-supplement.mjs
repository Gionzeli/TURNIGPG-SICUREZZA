/**
 * Select month-bound payroll supplements for the consultant report.
 * Archived PDF data wins; legacy app data is used only when its month matches.
 */
export function selectConsultantPayrollMonthSupplements({
  archivedPayroll = null,
  legacyMatches = false,
  legacyExtra = {}
} = {}) {
  const archivedTaxes = archivedPayroll && typeof archivedPayroll === "object"
    ? (Array.isArray(archivedPayroll.localTaxes) ? archivedPayroll.localTaxes
      : Array.isArray(archivedPayroll.local_taxes) ? archivedPayroll.local_taxes : [])
    : [];
  const legacyTaxes = legacyMatches && Array.isArray(legacyExtra.payrollLocalTaxes)
    ? legacyExtra.payrollLocalTaxes : [];

  // Archived PDF rows take precedence. When the archived extraction is empty
  // or partial, fill only missing tax rows from the same-month legacy snapshot.
  const taxIdentity = item => {
    const code = String(item?.code || "").trim().toUpperCase();
    if (code) return "code:" + code;
    const label = String(item?.label || "").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
    return "label:" + label + "|" + String(item?.kind || "altra");
  };
  const localTaxes = archivedTaxes.slice();
  const knownTaxRows = new Set(localTaxes.map(taxIdentity));
  for (const item of legacyTaxes) {
    const key = taxIdentity(item);
    if (!key || key === "label:|altra" || knownTaxRows.has(key)) continue;
    localTaxes.push(item);
    knownTaxRows.add(key);
  }

  if (!archivedPayroll && !legacyMatches) return { localTaxes: [], leave: null };
  return {
    localTaxes,
    // Leave balances remain authoritative to the archived payslip when present.
    leave: archivedPayroll?.leave && typeof archivedPayroll.leave === "object"
      ? archivedPayroll.leave
      : legacyMatches && legacyExtra.leavePayslip && typeof legacyExtra.leavePayslip === "object"
        ? legacyExtra.leavePayslip : null
  };
}
