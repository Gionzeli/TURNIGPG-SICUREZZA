/**
 * Compares explicit overtime quantities on the payslip with shift-derived
 * daily overtime candidates and, when available, the attendance statement.
 * This is a document-evidence check, not a legal entitlement calculation.
 */
function decimalHours(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
  const raw = String(value).trim().replace(/\s/g, "");
  if (!/^\d+(?:[,.]\d{1,5})?$/.test(raw)) return null;
  const parsed = Number(raw.replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function hoursToMinutes(value) {
  return value === null ? null : Math.round(value * 60);
}

export function reconcilePayrollQuantityEvidence({
  payrollLines = [],
  overtimeAnalysis = null,
  attendance = null,
  scheduleSystem = null
} = {}) {
  if (scheduleSystem !== "6+1+1") {
    return {
      status: "not_applicable",
      scheduleSystem: scheduleSystem || null,
      note: "Il confronto quantitativo dello straordinario richiede la selezione esplicita del ciclo 6+1+1."
    };
  }
  if (!Array.isArray(payrollLines)) throw new TypeError("payrollLines must be an array");

  const overtimeLines = payrollLines.filter(line =>
    /straordin|ore extra/i.test(String(line?.label || ""))
  );
  let paidHours = 0;
  let readableLineCount = 0;
  let unreadableLineCount = 0;
  for (const line of overtimeLines) {
    const unit = String(line?.unit || "").trim().toUpperCase();
    const quantity = decimalHours(line?.quantity);
    if (quantity === null || !["ORE", "ORA", "H", "HR"].includes(unit)) {
      unreadableLineCount++;
      continue;
    }
    paidHours += quantity;
    readableLineCount++;
  }

  const paidMinutes = readableLineCount ? hoursToMinutes(paidHours) : null;
  const shiftMinutes = overtimeAnalysis?.status === "analysis_only" &&
    Number.isFinite(overtimeAnalysis.totalCandidateMinutes)
    ? Math.max(0, Math.round(overtimeAnalysis.totalCandidateMinutes))
    : null;
  let attendanceHours = decimalHours(attendance?.totals?.straordinario);
  if (attendanceHours === null && Array.isArray(attendance)) {
    const dailyOvertime = attendance
      .map(day => decimalHours(day?.overtime_hours))
      .filter(value => value !== null);
    if (dailyOvertime.length) {
      attendanceHours = dailyOvertime.reduce((sum, value) => sum + value, 0);
    }
  }
  const attendanceMinutes = hoursToMinutes(attendanceHours);

  const differences = {
    shiftVsPayslipMinutes: shiftMinutes === null || paidMinutes === null ? null : shiftMinutes - paidMinutes,
    shiftVsAttendanceMinutes: shiftMinutes === null || attendanceMinutes === null ? null : shiftMinutes - attendanceMinutes,
    payslipVsAttendanceMinutes: paidMinutes === null || attendanceMinutes === null ? null : paidMinutes - attendanceMinutes
  };
  const comparableDifferences = Object.values(differences).filter(value => value !== null);
  const hasDifference = comparableDifferences.some(value => value !== 0);

  let status = "incomplete";
  if (!overtimeLines.length) status = "paid_quantity_missing";
  else if (unreadableLineCount > 0) status = "paid_quantity_incomplete";
  else if (paidMinutes === null) status = "paid_quantity_unreadable";
  else if (differences.payslipVsAttendanceMinutes !== null && differences.payslipVsAttendanceMinutes !== 0) status = "review";
  else if (shiftMinutes !== null && hasDifference) status = "review";
  else if (differences.payslipVsAttendanceMinutes === 0) status = "matched";
  else if (shiftMinutes === null) status = "shift_evidence_missing";
  else if (hasDifference) status = "review";
  else if (attendanceMinutes !== null || paidMinutes !== null) status = "matched";

  return {
    status,
    scheduleSystem,
    shiftCandidateHours: shiftMinutes === null ? null : Number((shiftMinutes / 60).toFixed(2)),
    payslipOvertimeHours: paidMinutes === null ? null : Number((paidMinutes / 60).toFixed(2)),
    attendanceOvertimeHours: attendanceMinutes === null ? null : Number((attendanceMinutes / 60).toFixed(2)),
    overtimeLineCount: overtimeLines.length,
    readableOvertimeLineCount: readableLineCount,
    unreadableOvertimeLineCount: unreadableLineCount,
    differences,
    note: differences.payslipVsAttendanceMinutes === 0
      ? "Il totale dello straordinario del cedolino coincide con quello dello statino. Il confronto con i singoli turni resta separato perché manca un limite giornaliero verificato; non viene stimato né inventato."
      : overtimeAnalysis?.status === "awaiting_verified_daily_parameters"
        ? "Il confronto con i singoli turni resta sospeso: non è disponibile un limite giornaliero contrattuale/aziendale verificato. Il totale del cedolino e quello dello statino sono confrontati separatamente."
        : "Confronto delle quantità dichiarate: non stabilisce se le ore siano giuridicamente straordinarie o dovute. I candidati turni richiedono un parametro giornaliero verificato, autorizzazioni, pause, accordi e causali."
  };
}
