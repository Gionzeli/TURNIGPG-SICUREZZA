function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ""));
}

function normalizedType(value) {
  return String(value ?? "").trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s.-]+/g, "_");
}

function reviewPayrollRole(payrollLines, ledgerRows, role) {
  const candidates = payrollLines
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row?.payrollRole === role);
  if (!candidates.length) return null;

  const duplicate = candidates.some(({ index }) => ledgerRows[index]?.duplicateCandidate === true);
  const quantities = candidates.map(({ row }) => row?.quantity);
  const units = new Set(candidates.map(({ row }) => row?.quantityUnit));
  const validQuantities = quantities.every(value =>
    value !== null && value !== undefined && value !== "" &&
    Number.isFinite(Number(value)) && Number(value) >= 0
  );
  const quantityComparable = validQuantities && units.size === 1 &&
    (units.has("days") || units.has("hours"));
  const printedQuantity = !duplicate && quantityComparable
    ? Math.round(quantities.reduce((sum, value) => sum + Number(value), 0) * 100) / 100
    : null;
  const quantityUnit = printedQuantity === null ? null : [...units][0];

  const amounts = candidates.map(({ index }) => {
    const ledgerRow = ledgerRows[index];
    return ledgerRow?.amountParseStatus === "parsed" &&
      ledgerRow?.includedInTotals === true &&
      Number.isFinite(Number(ledgerRow.amount))
      ? Number(ledgerRow.amount) : null;
  });
  const printedAmount = !duplicate && amounts.every(value => value !== null)
    ? Math.round(amounts.reduce((sum, value) => sum + value, 0) * 100) / 100
    : null;

  return {
    role,
    rowsFound: candidates.length,
    printedQuantity,
    quantityUnit,
    printedAmount,
    duplicateEvidence: duplicate,
    status: duplicate ? "duplicate-payroll-evidence-review"
      : !quantityComparable ? "quantity-or-unit-not-comparable"
        : "printed-evidence-readable"
  };
}

/**
 * Reviews explicit weekly-rest work and related payroll evidence.
 * G4 sixth-day allowance is shown as a distinct role, never equated with
 * Securpol weekly-rest-not-recovered compensation.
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

  const ledgerRows = Array.isArray(adaptedResult.payrollLedger?.rows)
    ? adaptedResult.payrollLedger.rows : [];
  const weeklyRestEvidence = reviewPayrollRole(
    adaptedResult.payrollLines, ledgerRows, "weekly-rest-not-recovered-40"
  );
  const sixthDayEvidence = reviewPayrollRole(
    adaptedResult.payrollLines, ledgerRows, "sixth-day-allowance"
  );

  let status = "no-payroll-role-evidence";
  let printedQuantity = null;
  let printedAmount = null;
  let quantityUnit = null;

  if (weeklyRestEvidence) {
    if (weeklyRestEvidence.status === "duplicate-payroll-evidence-review") {
      status = weeklyRestEvidence.status;
    } else if (weeklyRestEvidence.quantityUnit !== "days" ||
        weeklyRestEvidence.printedQuantity === null) {
      status = "quantity-or-unit-not-comparable";
    } else {
      printedQuantity = weeklyRestEvidence.printedQuantity;
      quantityUnit = "days";
      status = Math.abs(printedQuantity - workedRestDates.length) <= 0.01
        ? "quantity-equal-recovery-unverified"
        : "quantity-differs-recovery-unverified";
    }
    printedAmount = weeklyRestEvidence.printedAmount;
  }

  const payrollEvidence = [weeklyRestEvidence, sixthDayEvidence].filter(Boolean).map(item => ({
    ...item,
    relationshipToWeeklyRest: item.role === "sixth-day-allowance"
      ? "distinct-role-not-equivalent-to-weekly-rest"
      : "weekly-rest-not-recovered-candidate"
  }));

  return {
    workedRestDates,
    workedRestDays: workedRestDates.length,
    compensatoryRestDates,
    compensatoryRestDays: compensatoryRestDates.length,
    payrollRole: "weekly-rest-not-recovered-40",
    payrollRowsFound: weeklyRestEvidence?.rowsFound ?? 0,
    printedQuantity,
    quantityUnit,
    printedAmount,
    status,
    payrollEvidence,
    recoveryLinkageVerified: false,
    monetaryEntitlementCalculated: false,
    note: "Confronto documentale preliminare: i giorni di lavoro sul riposo sono contati solo se il calendario dei riposi è stato fornito esplicitamente. I riposi compensativi sono elencati separatamente ma non abbinati automaticamente ai giorni lavorati. La voce G4 indennità sesto giorno è esposta separatamente e non viene equiparata alla voce Securpol riposi non goduti. Quantità e importi stampati sono evidenze documentali, non prova dell'importo dovuto né della mancata fruizione del recupero."
  };
}
