/**
 * Cross-checks payslip labels against shift-derived evidence.
 * This is a presence check only: it does not infer payable hours, entitlement,
 * contractual rates, or missing money.
 */
const CATEGORY_EVIDENCE = Object.freeze({
  night_work: report => report.time?.totals?.nightMinutes || 0,
  sunday_work: report => report.time?.totals?.sundayMinutes || 0,
  holiday_work: report => report.time?.totals?.holidayMinutes || 0,
  worked_weekly_rest: report => report.restCycle?.totals?.weeklyRestWorkedDays || 0,
  worked_compensatory_rest: report => report.restCycle?.totals?.compensatoryRestWorkedDays || 0
});

const LABELS = Object.freeze({
  night_work: "Lavoro notturno",
  sunday_work: "Lavoro domenicale",
  holiday_work: "Lavoro festivo",
  worked_weekly_rest: "Riposo settimanale lavorato",
  worked_compensatory_rest: "Riposo compensativo lavorato"
});

export function reconcilePayrollLinesWithShiftEvidence({ payrollLineAnalysis = {}, time = {}, restCycle = {} } = {}) {
  const report = { time, restCycle };
  const lines = Array.isArray(payrollLineAnalysis.lines) ? payrollLineAnalysis.lines : [];
  const categories = Object.entries(CATEGORY_EVIDENCE).map(([category, evidenceFor]) => {
    const paidLines = lines.filter(line => line.category === category);
    const evidenceCount = Number(evidenceFor(report)) || 0;
    const paidLineCount = paidLines.length;
    const status = paidLineCount && evidenceCount ? "present_both"
      : paidLineCount ? "paid_line_without_shift_evidence"
      : evidenceCount ? "shift_evidence_without_paid_line"
      : "no_evidence";
    return {
      category,
      label: LABELS[category],
      paidLineCount,
      paidLabels: paidLines.map(line => line.label),
      shiftEvidence: evidenceCount,
      status
    };
  });
  return {
    schema: "turnigpg.payroll-shift-evidence.v1",
    status: categories.some(item => item.status === "paid_line_without_shift_evidence" || item.status === "shift_evidence_without_paid_line")
      ? "review"
      : "informational",
    categories,
    note: "Confronto di presenza tra etichette del cedolino e dati importati dai turni. Una differenza richiede controllo documentale: non dimostra da sola un errore in busta paga né un diritto economico."
  };
}
