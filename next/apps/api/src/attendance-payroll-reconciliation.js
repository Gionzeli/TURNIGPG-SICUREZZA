function parsePayrollDecimalHours(value) {
  // Le quantità del cedolino Zucchetti sono ore decimali (es. 40,50 = 40,5 h),
  // mentre lo statino presenze espone ore:minuti nel campo "hm".
  const raw = String(value ?? "").trim().replace(",", ".");
  if (!/^\d{1,3}(?:\.\d{1,4})?$/.test(raw)) return null;
  const hours = Number(raw);
  if (!Number.isFinite(hours) || hours < 0 || hours > 1000) return null;
  return Math.round(hours * 60);
}

function fieldValue(row) {
  const raw = row?.field_value;
  if (typeof raw === "string" || typeof raw === "number") return raw;
  if (raw && typeof raw === "object" && raw.ambiguous !== true) return raw.candidate ?? raw.value ?? null;
  return null;
}

function result(fieldKey, label, actualMinutes, rows) {
  const eligible = rows.filter(row => row.field_key === fieldKey &&
    ["confirmed", "corrected"].includes(row.verification_status));
  if (eligible.length !== 1) return {
    fieldKey, label, status: eligible.length > 1 ? "ambiguous" : "not_found",
    attendanceMinutes: actualMinutes, payrollMinutes: null, differenceMinutes: null
  };
  const payrollMinutes = parsePayrollDecimalHours(fieldValue(eligible[0]));
  if (payrollMinutes === null) return {
    fieldKey, label, status: "invalid_value", attendanceMinutes: actualMinutes,
    payrollMinutes: null, differenceMinutes: null, candidateId: eligible[0].id
  };
  const differenceMinutes = actualMinutes - payrollMinutes;
  return {
    fieldKey, label, status: differenceMinutes === 0 ? "matched" : "mismatch",
    attendanceMinutes: actualMinutes, payrollMinutes, differenceMinutes,
    candidateId: eligible[0].id
  };
}

export function compareAttendanceSummaryAndPayroll(attendanceRows, payrollRows) {
  const rows = attendanceRows.filter(row => row.field_key === "attendance_summary" &&
    ["confirmed", "corrected"].includes(row.verification_status));
  if (rows.length !== 1) {
    return {
      method: "deterministic-confirmed-data-only",
      status: rows.length > 1 ? "ambiguous" : "attendance_not_confirmed",
      comparisons: [],
      warning: "Conferma una sola riga riepilogativa dello statino prima del confronto."
    };
  }
  const summary = rows[0].field_value;
  const overtimeFromCodes = Array.isArray(summary?.codeTotals)
    ? summary.codeTotals.filter(item => item.code === "ST" && Number.isInteger(item.minutes) && item.minutes >= 0)
    : [];
  const overtimeMinutes = Number.isInteger(summary?.overtimeMinutes) && summary.overtimeMinutes >= 0
    ? summary.overtimeMinutes
    : overtimeFromCodes.length === 1 ? overtimeFromCodes[0].minutes : null;
  if (!summary || summary.ambiguous === true ||
      !Number.isInteger(summary.ordinaryMinutes) || summary.ordinaryMinutes < 0 ||
      (summary.overtimeMinutes !== undefined && summary.overtimeMinutes !== null &&
        (!Number.isInteger(summary.overtimeMinutes) || summary.overtimeMinutes < 0)) ||
      overtimeFromCodes.length > 1) {
    return {
      method: "deterministic-confirmed-data-only",
      status: "attendance_incomplete",
      comparisons: [],
      warning: "Il riepilogo statino non contiene quantità ordinarie valide oppure presenta più totali straordinario ST."
    };
  }
  const comparisons = [
    result("paid_ordinary_hours", "Ore ordinarie (formato ore,minuti)", summary.ordinaryMinutes, payrollRows)
  ];
  if (overtimeMinutes !== null) {
    comparisons.push(result("paid_overtime_hours", "Ore straordinarie (formato ore,minuti)", overtimeMinutes, payrollRows));
  }
  return {
    method: "deterministic-confirmed-data-only",
    status: comparisons.some(item => item.status === "mismatch") ? "differences_found" :
      comparisons.every(item => item.status === "matched") ? "matched" : "partially_reconciled",
    comparisons,
    warning: "Lo statino usa ore:minuti (hm); le quantità del cedolino sono interpretate come ore decimali (es. 40,50 = 40 ore e 30 minuti). Confronta solo valori stampati e confermati. Non applica maggiorazioni o regole CCNL; valori mancanti o non confermati restano non confrontati."
  };
}
