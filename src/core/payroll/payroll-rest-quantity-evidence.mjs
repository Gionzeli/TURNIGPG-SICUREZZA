/**
 * Compares explicit "riposi non goduti" quantities with shift records
 * explicitly marked as worked weekly/compensatory rest.
 * Ordinary shifts are never reinterpreted as work on a rest day.
 */
function numericQuantity(value) {
  if (value === null || value === undefined || value === "") return null;
  const raw = String(value).trim().replace(/\s/g, "");
  if (!/^\d+(?:[,.]\d{1,5})?$/.test(raw)) return null;
  const parsed = Number(raw.replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function reconcileWorkedRestQuantityEvidence({
  payrollLines = [],
  shifts = []
} = {}) {
  if (!Array.isArray(payrollLines) || !Array.isArray(shifts)) {
    throw new TypeError("payrollLines and shifts must be arrays");
  }
  const lines = payrollLines.filter(line =>
    /riposi?\s+non\s+godut[oi]|riposi?\s+settimanali?\s+lavorat[oi]/i.test(String(line?.label || ""))
  );
  const paidDays = [];
  let unreadableLines = 0;
  for (const line of lines) {
    const unit = String(line?.unit || "").trim().toUpperCase();
    const quantity = numericQuantity(line?.quantity);
    if (quantity === null || !["GG", "G", "GIORNI", "GIORNO"].includes(unit)) {
      unreadableLines++;
      continue;
    }
    paidDays.push(quantity);
  }
  const paidQuantity = paidDays.length ? paidDays.reduce((sum, value) => sum + value, 0) : null;
  // Count calendar days, not shift segments: a split shift on one rest day
  // must never become two paid rest days.
  const workedWeeklyDates = [...new Set(shifts
    .filter(shift => shift?.rest_role === "weekly_rest" && (shift?.rest_worked === true || shift?.type === "riposo_lavorato"))
    .map(shift => shift.date).filter(Boolean))].sort();
  const workedCompensatoryDates = [...new Set(shifts
    .filter(shift => shift?.rest_role === "compensatory_rest" && (shift?.rest_worked === true || shift?.type === "riposo_compensativo_lavorato"))
    .map(shift => shift.date).filter(Boolean))].sort();
  const workedUnspecifiedDates = [...new Set(shifts
    .filter(shift => shift?.rest_role === "rest_unspecified" && (shift?.rest_worked === true || shift?.is_rest_not_enjoyed === true))
    .map(shift => shift.date).filter(Boolean))].sort();
  const workedWeekly = workedWeeklyDates.length;
  const workedCompensatory = workedCompensatoryDates.length;
  // Count explicitly marked but unclassified rest days without assigning a false role.
  const dates = [...new Set([...workedWeeklyDates, ...workedCompensatoryDates, ...workedUnspecifiedDates])].sort();
  const explicitWorkedDays = dates.length;
  const conflictingRoleDates = workedWeeklyDates.filter(date => workedCompensatoryDates.includes(date));
  let status = "no_paid_line";
  if (lines.length) {
    if (conflictingRoleDates.length) status = "conflicting_shift_rest_roles";
    else if (unreadableLines) status = "paid_quantity_unreadable";
    else if (paidQuantity === null) status = "paid_quantity_unreadable";
    else if (explicitWorkedDays === 0) status = "attribution_unavailable";
    else if (paidQuantity !== explicitWorkedDays) status = "quantity_difference";
    else status = "matched";
  } else if (explicitWorkedDays) {
    status = "shift_evidence_without_paid_line";
  }
  return {
    schema: "turnigpg.payroll-rest-quantity-evidence.v1",
    status,
    paidLineCount: lines.length,
    paidLabels: lines.map(line => line.label),
    paidDays: paidQuantity,
    explicitWorkedWeeklyRestDays: workedWeekly,
    explicitWorkedCompensatoryRestDays: workedCompensatory,
    explicitWorkedUnspecifiedRestDays: workedUnspecifiedDates.length,
    explicitWorkedRestDays: explicitWorkedDays,
    explicitWorkedRestDates: dates,
    conflictingRoleDates,
    differenceDays: paidQuantity === null || explicitWorkedDays === 0 ? null : paidQuantity - explicitWorkedDays,
    paidDaysAttribution: lines.length ? "not_inferred_from_payslip_line" : null,
    note: "La voce cedolino RIPOSI NON GODUTI riporta una quantità complessiva, ma non distingue da sola riposo settimanale e riposo compensativo. Se non sono disponibili giornate esplicitamente documentate, la quantità resta aggregata e non attribuibile: non è una discrepanza né prova di mancato pagamento. Il sistema non inventa date o tipologie."
  };
}
