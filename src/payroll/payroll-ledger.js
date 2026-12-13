const LEDGER_CATEGORIES = [
  "competence",
  "benefit",
  "withholding",
  "employee-social-contribution",
  "employer-contribution",
  "social-contribution-review",
  "tax-base",
  "tax",
  "tax-deduction",
  "rounding",
  "informational",
  "unclassified"
];

function cents(value) {
  return Math.round((value + Number.EPSILON) * 100);
}

function fromCents(value) {
  return value / 100;
}

function duplicateKey(row) {
  return [
    String(row.code ?? "").trim().toUpperCase(),
    String(row.label ?? "").trim().toUpperCase().replace(/\s+/g, " "),
    row.amountKind ?? "",
    row.amount === null || row.amount === undefined ? "" : cents(Number(row.amount))
  ].join("|");
}

/**
 * Builds a cautious accounting ledger from normalized reader rows.
 * It never derives amounts from OCR evidence, quantities, bases or rates.
 * Potential exact duplicates are flagged and excluded from totals until reviewed.
 */
export function buildPayrollLedger(payrollLines = []) {
  const rows = Array.isArray(payrollLines) ? payrollLines : [];
  const keyed = new Map();

  for (const [index, row] of rows.entries()) {
    if (row?.amountParseStatus !== "parsed" || !Number.isFinite(Number(row.amount))) continue;
    const key = duplicateKey(row);
    if (!keyed.has(key)) keyed.set(key, []);
    keyed.get(key).push(index);
  }

  const duplicateIndexes = new Set();
  const duplicateGroups = [];
  for (const [key, indexes] of keyed.entries()) {
    if (indexes.length < 2) continue;
    indexes.forEach(index => duplicateIndexes.add(index));
    duplicateGroups.push({
      key,
      indexes,
      count: indexes.length,
      reason: "Possibile duplicato identico: escluso dai totali automatici fino a verifica."
    });
  }

  const normalizedRows = rows.map((row, index) => {
    const category = LEDGER_CATEGORIES.includes(row?.accountingCategory)
      ? row.accountingCategory
      : "unclassified";
    const parsed = row?.amountParseStatus === "parsed" && Number.isFinite(Number(row.amount));
    const duplicate = duplicateIndexes.has(index);
    return {
      index,
      code: String(row?.code ?? ""),
      label: String(row?.label ?? ""),
      category,
      role: row?.payrollRole ?? null,
      amount: parsed ? Number(row.amount) : null,
      amountKind: row?.accountingCategory ?? "unclassified",
      amountSourceField: row?.amountKind ?? "not-available",
      amountParseStatus: row?.amountParseStatus ?? (row?.amount == null ? "not-available" : "unverified"),
      quantity: row?.quantity !== null && row?.quantity !== undefined && row?.quantity !== "" && Number.isFinite(Number(row.quantity)) ? Number(row.quantity) : null,
      quantityUnit: row?.quantityUnit ?? "unknown",
      base: row?.base !== null && row?.base !== undefined && row?.base !== "" && Number.isFinite(Number(row.base)) ? Number(row.base) : null,
      rate: row?.rate !== null && row?.rate !== undefined && row?.rate !== "" && Number.isFinite(Number(row.rate)) ? Number(row.rate) : null,
      unitRate: row?.unitRate !== null && row?.unitRate !== undefined && row?.unitRate !== "" && Number.isFinite(Number(row.unitRate)) ? Number(row.unitRate) : null,
      unitRateSource: row?.unitRateSource ?? "not-available",
      duplicateCandidate: duplicate,
      includedInTotals: parsed && !duplicate,
      reviewRequired: !parsed || duplicate || category === "unclassified"
    };
  });

  const totals = Object.fromEntries(LEDGER_CATEGORIES.map(category => {
    const selected = normalizedRows.filter(row => row.category === category);
    const included = selected.filter(row => row.includedInTotals);
    const centsTotal = included.reduce((sum, row) => sum + cents(row.amount), 0);
    const hasUnresolved = selected.some(row => row.reviewRequired);
    return [category, {
      amount: included.length ? fromCents(centsTotal) : null,
      includedRows: included.length,
      excludedRows: selected.length - included.length,
      status: hasUnresolved ? "partial-review" : included.length ? "complete-from-readable-rows" : "no-readable-rows"
    }];
  }));

  // Role subtotals keep distinct withholding streams (e.g. IRPEF,
  // regional/municipal addizionali, IVS) separate instead of collapsing them.
  const roles = [...new Set(normalizedRows.map(row => row.role).filter(Boolean))].sort();
  const totalsByRole = Object.fromEntries(roles.map(role => {
    const selected = normalizedRows.filter(row => row.role === role);
    const included = selected.filter(row => row.includedInTotals);
    const centsTotal = included.reduce((sum, row) => sum + cents(row.amount), 0);
    return [role, {
      category: selected[0]?.category ?? "unclassified",
      amount: included.length ? fromCents(centsTotal) : null,
      includedRows: included.length,
      excludedRows: selected.length - included.length,
      status: selected.some(row => row.reviewRequired)
        ? "partial-review"
        : included.length ? "complete-from-readable-rows" : "no-readable-rows"
    }];
  }));

  const parsedRows = normalizedRows.filter(row => row.amountParseStatus === "parsed");
  return {
    rows: normalizedRows,
    totals,
    totalsByRole,
    duplicateGroups,
    counts: {
      totalRows: normalizedRows.length,
      parsedAmounts: parsedRows.length,
      unparsedAmounts: normalizedRows.filter(row => row.amountParseStatus === "unparsed").length,
      unavailableAmounts: normalizedRows.filter(row => row.amountParseStatus === "not-available").length,
      duplicateCandidates: duplicateIndexes.size,
      reviewRequired: normalizedRows.filter(row => row.reviewRequired).length
    },
    netPay: null,
    grossPay: null,
    status: duplicateGroups.length || normalizedRows.some(row => row.reviewRequired)
      ? "accounting-ledger-review-required"
      : "accounting-ledger-rows-classified"
  };
}


/**
 * Presents readable money amounts by mutually distinct ledger category.
 * It deliberately does not derive gross pay or net pay by adding unlike
 * buckets: tax bases, taxes, deductions, benefits and employer costs stay apart.
 */
export function reviewPayrollLedgerAmounts(ledger) {
  if (!ledger || !Array.isArray(ledger.rows) || !ledger.totals || !ledger.totalsByRole) {
    throw new TypeError("Registro contabile non valido");
  }
  const amount = category => ledger.totals[category]?.amount ?? null;
  const rowsFor = category => ledger.rows.filter(row => row.category === category);
  const review = {
    readableCompetenceSubtotal: amount("competence"),
    benefitsSubtotal: amount("benefit"),
    employeeWithholdingsSubtotal: amount("withholding"),
    employeeSocialContributionsSubtotal: amount("employee-social-contribution"),
    employerContributionsSubtotal: amount("employer-contribution"),
    socialContributionsToReviewSubtotal: amount("social-contribution-review"),
    taxableBases: {
      rows: rowsFor("tax-base").map(row => ({
        code: row.code, label: row.label, amount: row.amount,
        includedInTotals: row.includedInTotals, reviewRequired: row.reviewRequired
      }))
    },
    taxesSubtotal: amount("tax"),
    taxDeductionsSubtotal: amount("tax-deduction"),
    roundingSubtotal: amount("rounding"),
    informationalSubtotal: amount("informational"),
    unclassifiedRows: rowsFor("unclassified").map(row => ({
      code: row.code, label: row.label, amount: row.amount,
      amountParseStatus: row.amountParseStatus
    })),
    duplicateGroups: ledger.duplicateGroups,
    counts: ledger.counts,
    status: ledger.status,
    netPay: null,
    grossPay: null,
    totalsAreNonAdditive: true,
    note: "Importi mostrati per categoria contabile, senza sommare basi imponibili, imposte, trattenute, contributi e benefici tra loro. Il subtotale competenze non equivale automaticamente al lordo fiscale o al netto. Le righe duplicate o non leggibili restano escluse."
  };
  return review;
}


/**
 * Checks arithmetic only when a caller supplies a fully explicit calculation
 * contract. "full-rate" means base * quantity * (1 + rate/100);
 * "premium-only" means base * quantity * rate/100.
 * No mode, unit, base, rate or quantity is inferred from OCR text.
 */
export function reviewPayrollLineArithmetic(payrollLines = [], toleranceAmount = 0.02) {
  if (!Array.isArray(payrollLines)) throw new TypeError("Voci cedolino non valide");
  const tolerance = Number(toleranceAmount);
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new TypeError("Tolleranza importi non valida");
  const reviewed = [];
  const notComparable = [];
  for (const [index, line] of payrollLines.entries()) {
    const calc = line?.calculation;
    if (!calc || !["full-rate", "premium-only", "unit-rate"].includes(calc.mode) ||
        !["hours", "days", "units"].includes(calc.quantityUnit)) {
      notComparable.push({
        index, code: String(line?.code ?? ""), label: String(line?.label ?? ""),
        reason: "Manca una base, quantità, unità e modalità di calcolo esplicita e verificata."
      });
      continue;
    }
    const base = Number(calc.base);
    const quantity = Number(calc.quantity);
    const ratePercent = Number(calc.ratePercent);
    const printedAmount = Number(line?.amount);
    const missingFormulaValue = [calc.base, calc.quantity].some(value =>
      value === null || value === undefined || value === ""
    ) || (calc.mode !== "unit-rate" &&
      (calc.ratePercent === null || calc.ratePercent === undefined || calc.ratePercent === ""));
    if (missingFormulaValue || ![base, quantity, ratePercent, printedAmount].every(Number.isFinite) ||
        base < 0 || quantity < 0 || ratePercent < 0 ||
        line?.amountParseStatus !== "parsed") {
      notComparable.push({
        index, code: String(line?.code ?? ""), label: String(line?.label ?? ""),
        reason: "Uno o più valori della formula non sono validi o non sono stati letti."
      });
      continue;
    }
    const raw = calc.mode === "unit-rate"
      ? base * quantity
      : calc.mode === "full-rate"
        ? base * quantity * (1 + ratePercent / 100)
        : base * quantity * ratePercent / 100;
    const expectedAmount = Math.round((raw + Number.EPSILON) * 100) / 100;
    const difference = Math.round((printedAmount - expectedAmount) * 100) / 100;
    reviewed.push({
      index, code: String(line?.code ?? ""), label: String(line?.label ?? ""),
      mode: calc.mode, quantityUnit: calc.quantityUnit,
      base, quantity, ratePercent,
      expectedAmount, printedAmount, difference,
      status: Math.abs(difference) <= tolerance ? "arithmetic-match" : "arithmetic-difference-review"
    });
  }
  return {
    reviewed,
    discrepancies: reviewed.filter(row => row.status !== "arithmetic-match"),
    notComparable,
    toleranceAmount: tolerance,
    status: notComparable.length || reviewed.some(row => row.status !== "arithmetic-match")
      ? "arithmetic-review-required"
      : reviewed.length ? "arithmetic-check-complete" : "no-arithmetic-rows",
    note: "Controllo aritmetico delle singole righe, non verifica della spettanza contrattuale. Le modalità full-rate e premium-only devono essere fornite esplicitamente; non vengono dedotte dal codice o dalla descrizione."
  };
}
