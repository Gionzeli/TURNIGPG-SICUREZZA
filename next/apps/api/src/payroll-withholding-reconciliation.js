const SCALE = 100000n;
const KNOWN_WITHHOLDING_KEYS = new Set([
  "employee_social_security",
  "social_security_contributions",
  "irpef_withholding",
  "substitute_tax_withholding",
  "irpef_net",
  "regional_additional_tax",
  "municipal_additional_tax",
  "provincial_additional_tax",
  "fifth_assignment",
  "garnishment",
  "union_dues",
  "other_withholding_line"
]);

function parseItalianAmount(value) {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new TypeError("Importo non valido");
  }
  let raw = String(value).trim().replace(/[€\s]/g, "");
  if (!raw || !/^-?[\d.]+(?:,\d{1,5})?$/.test(raw)) {
    throw new TypeError("Importo non valido");
  }
  const negative = raw.startsWith("-");
  if (negative) raw = raw.slice(1);
  const [wholeRaw, fractionRaw = ""] = raw.split(",");
  const whole = wholeRaw.replace(/[.]/g, "");
  if (!/^\d+$/.test(whole)) throw new TypeError("Importo non valido");
  const scaled = BigInt(whole) * SCALE + BigInt((fractionRaw + "00000").slice(0, 5));
  return negative ? -scaled : scaled;
}

function formatItalianAmount(value) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = (absolute / SCALE).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const fraction = (absolute % SCALE).toString().padStart(5, "0").replace(/0+$/, "").padEnd(2, "0");
  return (negative ? "-" : "") + whole + "," + fraction;
}

/**
 * Calculates only the residual deductions not already itemized.
 * itemizedWithholdings must contain confirmed rows with stable IDs and field keys.
 */
export function calculateOtherWithholdings({ totalWithholdings, itemizedWithholdings = [] }) {
  if (totalWithholdings === undefined || totalWithholdings === null || totalWithholdings === "") {
    return { status: "unavailable", total: null, itemizedTotal: null, residual: null, countedIds: [] };
  }
  const total = parseItalianAmount(totalWithholdings);
  if (total < 0n) throw new RangeError("Il totale delle trattenute non può essere negativo");

  const seen = new Set();
  const counted = [];
  let itemizedTotal = 0n;
  for (const row of itemizedWithholdings) {
    if (!row || typeof row.id !== "string" || !row.id || seen.has(row.id)) continue;
    if (row.confirmed !== true || row.isWithholding !== true) continue;
    if (!KNOWN_WITHHOLDING_KEYS.has(row.fieldKey) && row.fieldKey !== "custom_withholding") continue;
    const amount = parseItalianAmount(row.amount);
    if (amount < 0n) throw new RangeError("Una trattenuta non può avere importo negativo");
    seen.add(row.id);
    counted.push(row.id);
    itemizedTotal += amount;
  }

  const difference = total - itemizedTotal;
  if (difference < 0n) {
    return {
      status: "over_itemized",
      total: formatItalianAmount(total),
      itemizedTotal: formatItalianAmount(itemizedTotal),
      residual: "0,00",
      excess: formatItalianAmount(-difference),
      countedIds: counted
    };
  }
  return {
    status: "reconciled",
    total: formatItalianAmount(total),
    itemizedTotal: formatItalianAmount(itemizedTotal),
    residual: formatItalianAmount(difference),
    excess: "0,00",
    countedIds: counted
  };
}


function confirmedAmount(row) {
  const value = row.field_value;
  if (typeof value === "string" || typeof value === "number") return value;
  if (value && typeof value === "object") {
    if (value.ambiguous) return null;
    return value.candidate ?? value.amount ?? null;
  }
  return null;
}

/**
 * Builds a cautious reconciliation from reviewed database rows.
 * The total is used only when exactly one confirmed total is present.
 */
export function buildPayrollWithholdingSummary(rows = []) {
  const reviewed = rows.filter(row => ["confirmed", "corrected"].includes(row.verification_status));
  const totals = reviewed.filter(row => row.field_key === "other_withholdings_total");
  if (totals.length !== 1) {
    return {
      status: totals.length > 1 ? "ambiguous_total" : "unavailable",
      total: null, itemizedTotal: null, residual: null, excess: null, countedIds: []
    };
  }
  const total = confirmedAmount(totals[0]);
  if (total === null || total === "") {
    return { status: "ambiguous_total", total: null, itemizedTotal: null, residual: null, excess: null, countedIds: [] };
  }
  // Some payroll layouts expose the same deduction under both a specific
  // label and a generic summary label. Prefer the specific employee/withholding
  // field so the residual cannot subtract the same contribution twice.
  const hasEmployeeInps = reviewed.some(row => row.field_key === "employee_social_security");
  const hasIrpefWithholding = reviewed.some(row => row.field_key === "irpef_withholding");
  const itemizedWithholdings = reviewed
    .filter(row => row.id !== totals[0].id)
    .filter(row => !(hasEmployeeInps && row.field_key === "social_security_contributions"))
    .filter(row => !(hasIrpefWithholding && row.field_key === "irpef_net"))
    .map(row => {
      const fieldKey = row.field_key === "other_withholding_line" ? "custom_withholding" : row.field_key;
      return {
        id: String(row.id),
        fieldKey,
        amount: confirmedAmount(row),
        confirmed: true,
        isWithholding: fieldKey === "custom_withholding" || KNOWN_WITHHOLDING_KEYS.has(fieldKey)
      };
    })
    .filter(row => row.amount !== null && row.amount !== "");
  try {
    return calculateOtherWithholdings({ totalWithholdings: total, itemizedWithholdings });
  } catch {
    return { status: "invalid_amount", total: null, itemizedTotal: null, residual: null, excess: null, countedIds: [] };
  }
}
