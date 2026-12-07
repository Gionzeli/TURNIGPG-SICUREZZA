import { calculateShiftTotals } from "./shift-time-calculator.js";

const COMPARABLES = {
  paid_hours_total: ["Ore totali", totals => totals.totalMinutes],
  paid_night_hours: ["Ore notturne (22:00–06:00)", totals => totals.nightMinutes],
  paid_sunday_hours: ["Ore domenicali", totals => totals.sundayHours * 60],
  paid_holiday_hours: ["Ore festive nazionali", totals => totals.holidayHours * 60],
  paid_worked_rest_hours: ["Ore lavorate nel riposo dichiarato", totals => totals.workedRestDayHours * 60]
};

function candidateValue(row) {
  const value = row.field_value;
  if (typeof value === "number" || typeof value === "string") return value;
  if (value && typeof value === "object" && value.ambiguous !== true) return value.candidate ?? value.amount ?? null;
  return null;
}

function hoursToMinutes(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim().replace(/\s|h$/gi, "").replace(",", ".");
  if (!/^\d+(?:\.\d{1,4})?$/.test(raw)) return null;
  const hours = Number(raw);
  if (!Number.isFinite(hours) || hours < 0 || hours > 1000) return null;
  return Math.round(hours * 60);
}

function reviewedHours(payrollRows, fieldKey) {
  const rows = payrollRows.filter(row => row.field_key === fieldKey &&
    ["confirmed", "corrected"].includes(row.verification_status));
  if (rows.length !== 1) return { status: rows.length > 1 ? "ambiguous" : "not_found", minutes: null };
  const minutes = hoursToMinutes(candidateValue(rows[0]));
  return minutes === null ? { status: "invalid_value", minutes: null } : { status: "confirmed", minutes };
}

export function compareConfirmedShiftAndPayroll(shiftEntries, payrollRows) {
  const totals = calculateShiftTotals(shiftEntries);
  const ordinary = reviewedHours(payrollRows, "paid_ordinary_hours");
  const overtime = reviewedHours(payrollRows, "paid_overtime_hours");
  const hasTotal = payrollRows.some(row => row.field_key === "paid_hours_total" &&
    ["confirmed", "corrected"].includes(row.verification_status));
  const comparisons = Object.entries(COMPARABLES).map(([fieldKey, [label, expected]]) => {
    const rows = payrollRows.filter(row => row.field_key === fieldKey &&
      ["confirmed", "corrected"].includes(row.verification_status));
    if (rows.length !== 1) return {
      fieldKey, label, status: rows.length > 1 ? "ambiguous" : "not_found",
      workedMinutes: expected(totals), paidMinutes: null, differenceMinutes: null
    };
    const paidMinutes = hoursToMinutes(candidateValue(rows[0]));
    if (paidMinutes === null) return {
      fieldKey, label, status: "invalid_value", workedMinutes: expected(totals),
      paidMinutes: null, differenceMinutes: null, candidateId: rows[0].id
    };
    const workedMinutes = Math.round(expected(totals));
    const differenceMinutes = workedMinutes - paidMinutes;
    return {
      fieldKey, label, status: differenceMinutes === 0 ? "matched" : "mismatch",
      workedMinutes, paidMinutes, differenceMinutes, candidateId: rows[0].id
    };
  });
  const payrollHoursBreakdown = {
    ordinary: { status: ordinary.status, minutes: ordinary.minutes },
    overtime: { status: overtime.status, minutes: overtime.minutes }
  };
  if (!hasTotal && ordinary.minutes !== null && overtime.minutes !== null) {
    const paidMinutes = ordinary.minutes + overtime.minutes;
    const workedMinutes = totals.totalMinutes;
    comparisons.unshift({
      fieldKey: "paid_ordinary_plus_overtime_hours",
      label: "Ore ordinarie + straordinarie retribuite",
      status: workedMinutes === paidMinutes ? "matched" : "mismatch",
      workedMinutes, paidMinutes, differenceMinutes: workedMinutes - paidMinutes
    });
  }
  return {
    method: "deterministic-confirmed-data-only",
    rosterTotals: totals,
    payrollHoursBreakdown,
    comparisons,
    warning: "Il dettaglio ordinario/straordinario del cedolino viene mostrato separatamente. La somma viene confrontata con le ore dei turni solo quando entrambi i valori sono confermati e manca un totale retribuito autonomo. La classificazione delle ore straordinarie richiede soglie e regole CCNL verificate; non viene dedotta automaticamente. Le ore festive includono solo festività nazionali riconosciute dal calendario."
  };
}
