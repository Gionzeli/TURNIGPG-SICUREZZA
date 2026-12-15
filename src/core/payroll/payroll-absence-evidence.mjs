/**
 * Cross-check explicit absence/rest causals on payslip and attendance records.
 * Only explicit labels are compared: no absence, workday, or entitlement is inferred.
 */
const normalize = value => String(value || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const CATEGORY_PATTERNS = Object.freeze({
  vacation: /ferie|\bfe\b/,
  paid_leave: /permess[oi]|\bpe\b|\brol\b|\bperm\b|ex festivita|banca ore/,
  sickness: /malattia|\bmal\b|carenza malattia|integrazione malattia/,
  smonto: /smonto/,
  weekly_rest_not_worked: /riposo settimanale|riposo non lavorato/,
  compensatory_rest_not_worked: /riposo compensativo|compensativo non lavorato/
});

function explicitCausal(record) {
  const values = [record?.causale, record?.reason, record?.type, record?.label, record?.description,
    ...(Array.isArray(record?.codes) ? record.codes : [])];
  if (Number(record?.ferie_hours) > 0) values.push("ferie");
  return values.filter(value => value !== null && value !== undefined)
    .map(normalize).filter(Boolean).join(" ");
}

export function reconcileAbsenceEvidence({ payrollLineAnalysis = {}, attendance = [] } = {}) {
  if (!Array.isArray(attendance)) throw new TypeError("attendance must be an array");
  const payrollLines = Array.isArray(payrollLineAnalysis.lines) ? payrollLineAnalysis.lines : [];
  const categories = Object.entries(CATEGORY_PATTERNS).map(([category, pattern]) => {
    const paid = payrollLines.filter(line => category === "vacation" || category === "paid_leave" ? line.leaveType === category : line.category === category);
    const records = attendance.filter(record => pattern.test(explicitCausal(record)));
    const dates = [...new Set(records.map(record => record.date).filter(Boolean))].sort();
    const status = paid.length && records.length ? "present_both"
      : paid.length ? "paid_line_without_attendance_causal"
      : records.length ? "attendance_causal_without_paid_line"
      : "no_explicit_evidence";
    return { category, paidLineCount: paid.length, paidLabels: paid.map(line => line.label), attendanceRecordCount: records.length, attendanceDates: dates, status };
  });
  const review = categories.some(item => item.status === "paid_line_without_attendance_causal" || item.status === "attendance_causal_without_paid_line");
  return {
    schema: "turnigpg.payroll-absence-evidence.v1",
    status: review ? "review" : "informational",
    categories,
    safeguards: {
      absenceCountCalculated: false,
      absenceHoursCalculated: false,
      leaveTreatedAsWorkedTime: false,
      economicEntitlementsCalculated: false
    },
    note: "Confronto delle sole causali esplicite presenti nel cedolino e nello statino. Le ore ordinarie/straordinarie non vengono interpretate come ferie, permessi o malattia; una causale assente richiede verifica del documento originale."
  };
}
