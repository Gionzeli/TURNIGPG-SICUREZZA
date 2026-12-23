/**
 * Cross-checks payslip labels against dated shift-derived evidence.
 * Presence check only: no payable hours, entitlement, rates, or missing money inferred.
 */
const CATEGORY_EVIDENCE = Object.freeze({
  night_work: report => report.time?.totals?.nightMinutes || 0,
  sunday_work: report => report.time?.totals?.sundayMinutes || 0,
  holiday_work: report => report.time?.totals?.holidayMinutes || 0,
  worked_weekly_rest: report => report.restCycle?.totals?.weeklyRestWorkedDays || 0,
  worked_compensatory_rest: report => report.restCycle?.totals?.compensatoryRestWorkedDays || 0
});
const LABELS = Object.freeze({
  night_work: "Lavoro notturno", sunday_work: "Lavoro domenicale",
  holiday_work: "Lavoro festivo", worked_weekly_rest: "Riposo settimanale lavorato",
  worked_compensatory_rest: "Riposo compensativo lavorato"
});
const lineEvidence = line => ({
  code: line.code || "", label: line.label || "", quantity: line.quantity ?? null,
  unit: line.unit ?? null, competence: line.competence ?? null,
  withholding: line.withholding ?? null, sourcePage: line.source_page ?? null,
  sourceLine: line.source_line ?? null
});
export function reconcilePayrollLinesWithShiftEvidence({ payrollLineAnalysis = {}, time = {}, restCycle = {} } = {}) {
  const report = { time, restCycle };
  const lines = Array.isArray(payrollLineAnalysis.lines) ? payrollLineAnalysis.lines : [];
  const categories = Object.entries(CATEGORY_EVIDENCE).map(([category, evidenceFor]) => {
    const paidLines = lines.filter(line => line.category === category);
    const evidenceCount = Number(evidenceFor(report)) || 0;
    const minuteKey = category === "holiday_work" ? "holidayMinutes" : category === "night_work" ? "nightMinutes" : "sundayMinutes";
    const datedDays = ["holiday_work", "night_work", "sunday_work"].includes(category)
      ? (Array.isArray(time.days) ? time.days.filter(day => Number(day?.[minuteKey]) > 0) : []) : [];
    const shiftDates = [...new Set(datedDays.map(day => day.date).filter(Boolean))].sort();
    const shiftMinutes = datedDays.reduce((sum, day) => sum + Number(day[minuteKey] || 0), 0);
    const status = paidLines.length && evidenceCount ? "present_both"
      : paidLines.length ? "paid_line_without_shift_evidence"
      : evidenceCount ? "shift_evidence_without_paid_line" : "no_evidence";
    return { category, label: LABELS[category], paidLineCount: paidLines.length,
      paidLabels: paidLines.map(line => line.label), paidLines: paidLines.map(lineEvidence),
      shiftEvidence: evidenceCount, shiftDates, shiftMinutes, status };
  });
  return { schema: "turnigpg.payroll-shift-evidence.v2",
    status: categories.some(item => item.status === "paid_line_without_shift_evidence" || item.status === "shift_evidence_without_paid_line") ? "review" : "informational",
    categories,
    note: "Confronto di presenza tra etichette del cedolino e dati importati dai turni. Le date e le righe originali sono mostrate quando disponibili. Una differenza richiede controllo documentale: non dimostra da sola un errore in busta paga né un diritto economico." };
}
