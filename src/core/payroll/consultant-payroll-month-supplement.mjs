/**
 * Select month-bound payroll supplements for the consultant report.
 * Archived PDF data wins; legacy app data is used only when its month matches.
 */
export function selectConsultantPayrollMonthSupplements({
  archivedPayroll = null,
  legacyMatches = false,
  legacyExtra = {}
} = {}) {
  if (archivedPayroll && typeof archivedPayroll === "object") {
    return {
      localTaxes: Array.isArray(archivedPayroll.localTaxes) ? archivedPayroll.localTaxes : Array.isArray(archivedPayroll.local_taxes) ? archivedPayroll.local_taxes : [],
      leave: archivedPayroll.leave && typeof archivedPayroll.leave === "object"
        ? archivedPayroll.leave : null
    };
  }
  if (!legacyMatches) return { localTaxes: [], leave: null };
  return {
    localTaxes: Array.isArray(legacyExtra.payrollLocalTaxes) ? legacyExtra.payrollLocalTaxes : [],
    leave: legacyExtra.leavePayslip && typeof legacyExtra.leavePayslip === "object"
      ? legacyExtra.leavePayslip : null
  };
}
