function validDate(value) {
  return /^\\d{4}-\\d{2}-\\d{2}$/.test(String(value ?? ""));
}

function normalizedType(value) {
  return String(value ?? "").trim().toLowerCase()
    .normalize("NFD").replace(/[\\u0300-\\u036f]/g, "")
    .replace(/[\\s.-]+/g, "_");
}

/**
 * Reviews the relationship between work performed on an explicitly declared
 * weekly-rest date and the printed Securpol rest-not-recovered payroll line.
 * It compares only raw day quantities. A later compensatory-rest date is
 * exposed separately but never paired to a worked-rest date by assumption.
 */
export function reviewHv17RestCompensation({ adaptedResult }) {
  if (!adaptedResult || !Array.isArray(adaptedResult.shifts) ||
      !Array.isArray(adaptedResult.absences) ||
      !Array.isArray(adaptedResult.payrollLines)) {
    throw new TypeError("Risultato adattato turni/cedolino non valido");
  }

  const workedRestDates = [...new Set(adaptedResult.shifts
    .filter(row => row?.kind === "rest" && validDate(row.date))
    .map(row => row.date))].sort();

  const compensatoryRestDates = [...new Set(adaptedResult.absences
    .filter(row => normalizedType(row?.type) === "riposo_compensativo" && validDate(row.date))
    .map(row => row.date))].sort();

  const candidates = adaptedResult.payrollLines
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row?.payrollRole === "weekly-rest-not-recovered-40");

  const ledgerRows = Array.isArray(adaptedResult.payrollLedger?.rows)
    ? adaptedResult.payrollLedger.rows : [];
  const duplicateCandidates = candidates.filter(({ index }) => ledgerRows[index]?.duplicateCandidate === true);

  let status = "no-payroll-role-evidence";
  let printedQuantity = null;
  let printedAmount = null;
  let quantityUnit = null;

  if (candidates.length > 0) {
    const quantities = candidates.map(({ row }) => row?.quantity);
    const units = new Set(candidates.map(({ row }) => row?.quantityUnit));
    const validQuantities = quantities.every(value =>
      value !== null && value !== undefined && value !== "" &&
      Number.isFinite(Number(value)) && Number(value) >= 0
    );

    if (duplicateCandidates.length > 0) {
      status = "duplicate-payroll-evidence-review";
    } else if (!validQuantities || units.size !== 1 || !units.has("days")) {
      status = "quantity-or-unit-not-comparable";
    } else {
      printedQuantity = Math.round(quantities.reduce((sum, value) => sum + Number(value), 0) * 100) / 100;
      quantityUnit = "days";
      status = Math.abs(printedQuantity - workedRestDates.length) <= 0.01
        ? "quantity-equal-recovery-unverified"
        : "quantity-differs-recovery-unverified";
    }

    const amounts = candidates.map(({ row, index }) => {
      const ledgerRow = ledgerRows[index];
      return ledgerRow?.amountParseStatus === "parsed" &&
        ledgerRow?.includedInTotals === true &&
        Number.isFinite(Number(ledgerRow.amount))
        ? Number(ledgerRow.amount) : null;
    });
    if (amounts.every(value => value !== null)) {
      printedAmount = Math.round(amounts.reduce((sum, value) => sum + value, 0) * 100) / 100;
    }
  }

  return {
    workedRestDates,
    workedRestDays: workedRestDates.length,
    compensatoryRestDates,
    compensatoryRestDays: compensatoryRestDates.length,
    payrollRole: "weekly-rest-not-recovered-40",
    payrollRowsFound: candidates.length,
    printedQuantity,
    quantityUnit,
    printedAmount,
    status,
    recoveryLinkageVerified: false,
    monetaryEntitlementCalculated: false,
    note: "Confronto documentale preliminare: i giorni di lavoro sul riposo sono contati solo se il calendario dei riposi è stato fornito esplicitamente. I riposi compensativi sono elencati separatamente ma non abbinati automaticamente ai giorni lavorati. La quantità e l'importo del cedolino sono evidenze stampate, non prova dell'importo dovuto né della mancata fruizione del recupero."
  };
}
