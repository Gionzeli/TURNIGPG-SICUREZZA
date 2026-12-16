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
  weekly_rest_not_worked: /riposo settimanale|riposo non lavorato|weekly rest/,
  compensatory_rest_not_worked: /riposo compensativo|compensativo non lavorato|compensatory rest/
});

function explicitCausal(record) {
  const values = [record?.causale, record?.reason, record?.type, record?.label, record?.description, record?.rest_role,
    ...(Array.isArray(record?.codes) ? record.codes : [])];
  if (Number(record?.ferie_hours) > 0) values.push("ferie");
  return values.filter(value => value !== null && value !== undefined)
    .map(normalize).filter(Boolean).join(" ");
}

export function reconcileAbsenceEvidence({ payrollLineAnalysis = {}, attendance = [], shifts = [] } = {}) {
  if (!Array.isArray(attendance) || !Array.isArray(shifts)) throw new TypeError("attendance and shifts must be arrays");
  const payrollLines = Array.isArray(payrollLineAnalysis.lines) ? payrollLineAnalysis.lines : [];
  const categories = Object.entries(CATEGORY_PATTERNS).map(([category, pattern]) => {
    const paid = payrollLines.filter(line => category === "vacation" || category === "paid_leave" ? line.leaveType === category : line.category === category);
    const attendanceMatches = attendance.filter(record => pattern.test(explicitCausal(record)));
    const shiftMatches = shifts.filter(record => {
      const type = String(record?.type || "").toLowerCase();
      if (category === "weekly_rest_not_worked" && (type === "riposo_lavorato" || record?.rest_worked === true)) return false;
      if (category === "compensatory_rest_not_worked" && (type === "riposo_compensativo_lavorato" || record?.rest_worked === true)) return false;
      if (category === "vacation" || category === "paid_leave" || category === "smonto" || category === "weekly_rest_not_worked" || category === "compensatory_rest_not_worked") {
        return pattern.test(explicitCausal(record));
      }
      return false;
    });
    const hasEvidence = attendanceMatches.length + shiftMatches.length > 0;
    const dates = [...new Set([...attendanceMatches, ...shiftMatches].map(record => record.date).filter(Boolean))].sort();
    const status = paid.length && hasEvidence ? "present_both"
      : paid.length ? "paid_line_without_attendance_causal"
      : hasEvidence ? "attendance_causal_without_paid_line"
      : "no_explicit_evidence";
    const paidQuantities = paid.map(line => ({
      label: line.label,
      quantity: line.quantity ?? null,
      unit: line.unit ?? null,
      period: line.period ?? null,
      yearToDate: line.year_to_date ?? null,
      accrued: line.accrued_quantity ?? null,
      used: line.used_quantity ?? null,
      openingBalance: line.opening_balance ?? null,
      closingBalance: line.closing_balance ?? null,
      balanceUnit: line.balance_unit ?? line.unit ?? null
    }));
    const shiftHours = shiftMatches.reduce((sum, record) => {
      const value = Number(record.hours);
      return Number.isFinite(value) && value > 0 ? sum + value : sum;
    }, 0);
    const shiftHoursKnown = shiftMatches.some(record => Number.isFinite(Number(record.hours)) && Number(record.hours) > 0);
    return { category, paidLineCount: paid.length, paidLabels: paid.map(line => line.label),
      paidQuantities, shiftHours: shiftHoursKnown ? Number(shiftHours.toFixed(2)) : null,
      attendanceRecordCount: attendanceMatches.length, attendanceDates: [...new Set(attendanceMatches.map(record => record.date).filter(Boolean))].sort(),
      shiftRecordCount: shiftMatches.length, shiftDates: [...new Set(shiftMatches.map(record => record.date).filter(Boolean))].sort(), status };
  });
  const review = categories.some(item => item.status === "paid_line_without_attendance_causal" || item.status === "attendance_causal_without_paid_line");
  const leaveBalances = categories.filter(item => item.category === "vacation" || item.category === "paid_leave")
    .map(item => ({
      category: item.category,
      entries: item.paidQuantities,
      hasExplicitClosingBalance: item.paidQuantities.some(entry => entry.closingBalance !== null && entry.closingBalance !== ""),
      hasExplicitAccruedAndUsed: item.paidQuantities.some(entry =>
        entry.accrued !== null && entry.accrued !== "" && entry.used !== null && entry.used !== "")
    }));
  return {
    schema: "turnigpg.payroll-absence-evidence.v1",
    status: review ? "review" : "informational",
    categories,
    leaveBalances,
    safeguards: {
      absenceCountCalculated: false,
      absenceHoursCalculated: false,
      leaveTreatedAsWorkedTime: false,
      economicEntitlementsCalculated: false
    },
    note: "Confronto delle sole causali esplicite presenti nel cedolino e nello statino. Le ore ordinarie/straordinarie non vengono interpretate come ferie, permessi o malattia; una causale assente richiede verifica del documento originale."
  };
}
