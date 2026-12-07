const SCALE = 100000n;
const CATEGORIES = ["vacation", "permits", "rol", "ex_holidays", "bank_hours"];

function parseQuantity(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(?:\.\d{1,5})?$/.test(raw)) return null;
  const [whole, fraction = ""] = raw.split(".");
  return BigInt(whole) * SCALE + BigInt((fraction + "00000").slice(0, 5));
}

function formatQuantity(value) {
  const whole = (value / SCALE).toString();
  const fraction = (value % SCALE).toString().padStart(5, "0").replace(/0+$/, "");
  return fraction ? whole + "," + fraction : whole;
}

function isConfirmed(item) {
  return item && item.confirmed === true && item.value !== undefined && item.value !== null &&
    item.value !== "" && (item.unit === "hours" || item.unit === "days");
}

function consecutiveMonths(previousPeriod, currentPeriod) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(previousPeriod ?? "") ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(currentPeriod ?? "")) return false;
  const [py, pm] = previousPeriod.split("-").map(Number);
  const [cy, cm] = currentPeriod.split("-").map(Number);
  return cy * 12 + cm === py * 12 + pm + 1;
}

/**
 * Reconciles balances across consecutive payslips only when every input was
 * explicitly confirmed and uses the same unit. No missing movement is inferred.
 */
export function reconcileLeaveBalances({ previousPeriod, currentPeriod, previousBalances = {}, currentBalances = {} }) {
  if (!consecutiveMonths(previousPeriod, currentPeriod)) {
    return { status: "period_not_consecutive", previousPeriod, currentPeriod, categories: [] };
  }
  const categories = CATEGORIES.map(category => {
    const previous = previousBalances[category]?.residual;
    const movement = currentBalances[category] ?? {};
    const accrued = movement.accrued;
    const used = movement.used;
    const residual = movement.residual;
    const inputs = [previous, accrued, used, residual];
    if (!inputs.every(isConfirmed)) {
      return { category, status: "incomplete", unit: null, expectedResidual: null, declaredResidual: null, difference: null };
    }
    const unit = previous.unit;
    if (inputs.some(item => item.unit !== unit)) {
      return { category, status: "unit_mismatch", unit, expectedResidual: null, declaredResidual: null, difference: null };
    }
    const quantities = inputs.map(item => parseQuantity(item.value));
    if (quantities.some(value => value === null)) {
      return { category, status: "invalid_quantity", unit, expectedResidual: null, declaredResidual: null, difference: null };
    }
    const [opening, earned, consumed, declared] = quantities;
    if (consumed > opening + earned) {
      return {
        category, status: "usage_exceeds_available",
        unit, expectedResidual: formatQuantity(opening + earned - consumed),
        declaredResidual: formatQuantity(declared),
        difference: formatQuantity(declared - (opening + earned - consumed))
      };
    }
    const expected = opening + earned - consumed;
    const difference = declared - expected;
    return {
      category, unit,
      status: difference === 0n ? "matched" : "mismatch",
      openingBalance: formatQuantity(opening),
      accrued: formatQuantity(earned),
      used: formatQuantity(consumed),
      expectedResidual: formatQuantity(expected),
      declaredResidual: formatQuantity(declared),
      difference: formatQuantity(difference)
    };
  });
  return {
    status: categories.some(item => item.status === "mismatch" || item.status === "usage_exceeds_available")
      ? "differences_found"
      : categories.some(item => item.status === "matched") ? "partially_reconciled" : "incomplete",
    previousPeriod, currentPeriod, categories,
    warning: "Confronto aritmetico dei soli saldi confermati su due cedolini consecutivi; non interpreta regole CCNL né corregge i documenti."
  };
}
