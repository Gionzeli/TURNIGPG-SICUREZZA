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
  law_104_leave: /legge 104|permess[oi] 104|art 33/,
  parental_leave: /congedo parentale/,
  family_care_leave_151: /congedo straordinario|art 42/,
  family_serious_leave_unpaid: /gravi motivi familiari|congedo familiare non retribuito/,
  family_serious_leave_unspecified: /congedo familiare/,
  family_event_leave_paid: /permess[oi].*(lutto|grave infermita)|lutto|grave infermita/,
  union_leave_unpaid: /permess[oi] sindacal[ei].*non retribuit|non retribuit.*permess[oi] sindacal[ei]/,
  union_leave_paid: /^(?!.*non retribuit).*permess[oi] sindacal[ei].*retribuit|^(?!.*non retribuit).*retribuit.*permess[oi] sindacal[ei]/,
  union_leave_unspecified: /permess[oi] sindacal[ei](?!.*retribuit)/,
  union_assembly_paid: /assemblea sindacal[ei]/,
  sickness: /malattia|\bmal\b|carenza malattia|integrazione malattia/,
  smonto: /smonto/,
  weekly_rest_not_worked: /riposo settimanale|riposo non lavorato|weekly rest/,
  compensatory_rest_not_worked: /riposo compensativo|compensativo non lavorato|compensatory rest/
});

function explicitCausal(record) {
  const values = [record?.causale, record?.reason, record?.type, record?.label, record?.description, record?.sourceCausale, record?.source_causale, record?.causaleOriginale, record?.causale_originale, record?.originalCausale, record?.original_causale, record?.rest_role,
    ...(Array.isArray(record?.codes) ? record.codes : [])];
  if (Number(record?.ferie_hours) > 0) values.push("ferie");
  return values.filter(value => value !== null && value !== undefined)
    .map(normalize).filter(Boolean).join(" ");
}

export function reconcileAbsenceEvidence({ payrollLineAnalysis = {}, attendance = [], shifts = [] } = {}) {
  if (!Array.isArray(attendance) || !Array.isArray(shifts)) throw new TypeError("attendance and shifts must be arrays");
  const payrollLines = Array.isArray(payrollLineAnalysis.lines) ? payrollLineAnalysis.lines : [];
  const categories = Object.entries(CATEGORY_PATTERNS).map(([category, pattern]) => {
    const isBalanceOnly = line => String(line?.code || "").startsWith("leave_balance_");
    const paid = payrollLines.filter(line => !isBalanceOnly(line) && (category === "vacation" || category === "paid_leave" ? line.leaveType === category : line.category === category));
    const balanceLines = (category === "vacation" || category === "paid_leave") ? payrollLines.filter(line => isBalanceOnly(line) && line.leaveType === category) : [];
    const attendanceMatches = attendance.filter(record => pattern.test(explicitCausal(record)));
    const shiftMatches = shifts.filter(record => {
      const type = String(record?.type || "").toLowerCase();
      if (category === "weekly_rest_not_worked" && (type === "riposo_lavorato" || record?.rest_worked === true)) return false;
      if (category === "compensatory_rest_not_worked" && (type === "riposo_compensativo_lavorato" || record?.rest_worked === true)) return false;
      if (category === "vacation" || category === "paid_leave" || category === "law_104_leave" || category === "parental_leave" || category === "family_care_leave_151" || category === "family_serious_leave_unpaid" || category === "family_serious_leave_unspecified" || category === "family_event_leave_paid" || category === "union_leave_unpaid" || category === "union_leave_unspecified" || category === "union_leave_paid" || category === "union_assembly_paid" || category === "smonto" || category === "weekly_rest_not_worked" || category === "compensatory_rest_not_worked") {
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
    const paidQuantities = [...paid, ...balanceLines].map(line => ({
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
    const evidenceStatus = status;
    const isScheduledRest = category === "weekly_rest_not_worked" || category === "compensatory_rest_not_worked";
    // Un riposo programmato e non lavorato è informazione di calendario, non una voce paga da abbinare.
    const displayStatus = isScheduledRest && !paid.length && hasEvidence ? "informational" : status;
    return { category, paidLineCount: paid.length, paidLabels: paid.map(line => line.label),
      paidQuantities, shiftHours: shiftHoursKnown ? Number(shiftHours.toFixed(2)) : null,
      attendanceRecordCount: attendanceMatches.length, attendanceDates: [...new Set(attendanceMatches.map(record => record.date).filter(Boolean))].sort(),
      shiftRecordCount: shiftMatches.length, shiftDates: [...new Set(shiftMatches.map(record => record.date).filter(Boolean))].sort(),
      attendanceEvidence: attendanceMatches.map(record => ({
        date: record.date || null,
        label: [record.causale, record.reason, record.type, record.label, record.description, record.status].filter(Boolean).join(" · "),
        codes: Array.isArray(record.codes) ? record.codes : [],
        hours: record.ordinary_hours ?? record.overtime_hours ?? record.ferie_hours ?? record.paid_leave_hours ?? null
      })),
      shiftEvidence: shiftMatches.map(record => ({
        date: record.date || null,
        label: [record.causale, record.reason, record.type, record.label, record.description, record.rest_role].filter(Boolean).join(" · "),
        hours: record.hours ?? null, type: record.type || null, restRole: record.rest_role || null
      })),
      evidenceStatus: displayStatus,
      sourceEvidenceStatus: evidenceStatus,
      paidLineEvidence: paid.map(line => ({
        code: line.code || "", label: line.label || "", quantity: line.quantity ?? null,
        unit: line.unit ?? null, competence: line.competence ?? null, withholding: line.withholding ?? null,
        sourcePage: line.source_page ?? null, sourceLine: line.source_line ?? null
      })), status: displayStatus };
  });
  // I riposi settimanali/compensativi programmati e non lavorati sono causali di calendario, non voci paga autonome.
  // La loro assenza dal cedolino non costituisce una differenza retributiva: si conservano le date come evidenza informativa.
  const review = categories.some(item =>
    ["vacation", "paid_leave", "sickness", "law_104_leave", "parental_leave", "family_care_leave_151", "family_serious_leave_unpaid", "family_serious_leave_unspecified", "family_event_leave_paid", "union_leave_paid", "union_assembly_paid", "union_leave_unspecified"].includes(item.category) &&
    (item.status === "paid_line_without_attendance_causal" || item.status === "attendance_causal_without_paid_line")
  );
  const leaveBalances = categories.filter(item => item.category === "vacation" || item.category === "paid_leave")
    .map(item => ({
      category: item.category,
      entries: item.paidQuantities,
      hasExplicitClosingBalance: item.paidQuantities.some(entry => entry.closingBalance !== null && entry.closingBalance !== ""),
      hasExplicitAccruedAndUsed: item.paidQuantities.some(entry =>
        entry.accrued !== null && entry.accrued !== "" && entry.used !== null && entry.used !== "")
    }));
  return {
    schema: "turnigpg.payroll-absence-evidence.v2",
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


const balanceNumber = value => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value).trim().replace(/\s/g, "");
  const normalized = text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

const monthIndex = value => {
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(value || ""));
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]);
  return month >= 1 && month <= 12 ? year * 12 + month - 1 : null;
};

/**
 * Compares explicit leave balances between consecutive monthly consultant reports.
 * It never rolls a balance forward or calculates accruals: it only checks printed values.
 */
export function reconcileLeaveBalanceProgression({ previousCompetenceDate, currentCompetenceDate, previousEvidence, currentEvidence } = {}) {
  const previousMonth = monthIndex(previousCompetenceDate);
  const currentMonth = monthIndex(currentCompetenceDate);
  if (previousMonth === null || currentMonth === null) throw new TypeError("valid competence dates are required");
  if (currentMonth <= previousMonth) throw new RangeError("current competence month must follow previous month");
  const consecutive = currentMonth === previousMonth + 1;
  const previousEntries = (previousEvidence?.leaveBalances || []).flatMap(group =>
    (group.entries || []).map(entry => ({ category: group.category, ...entry })));
  const currentEntries = (currentEvidence?.leaveBalances || []).flatMap(group =>
    (group.entries || []).map(entry => ({ category: group.category, ...entry })));
  const keys = new Set([...previousEntries, ...currentEntries].map(entry => entry.category));
  const comparisons = [...keys].map(category => {
    // Confronta solo il saldo finale e quello iniziale esplicitamente stampati;
    // le righe delle causali godute non devono creare ambiguità.
    const previous = previousEntries.filter(entry => entry.category === category &&
      entry.closingBalance !== null && entry.closingBalance !== "");
    const current = currentEntries.filter(entry => entry.category === category &&
      entry.openingBalance !== null && entry.openingBalance !== "");
    const previousClosing = previous.length === 1 ? balanceNumber(previous[0].closingBalance) : null;
    const currentOpening = current.length === 1 ? balanceNumber(current[0].openingBalance) : null;
    const previousUnit = previous.length === 1 ? String(previous[0].balanceUnit || previous[0].unit || "").toLowerCase() : "";
    const currentUnit = current.length === 1 ? String(current[0].balanceUnit || current[0].unit || "").toLowerCase() : "";
    const unit = previousUnit && previousUnit === currentUnit ? previousUnit : null;
    const status = !consecutive ? "non_consecutive_months"
      : previous.length !== 1 || current.length !== 1 ? "balance_not_explicit"
      : !previousUnit || !currentUnit ? "balance_unit_not_explicit"
      : previousUnit !== currentUnit ? "balance_unit_mismatch"
      : previousClosing === null || currentOpening === null ? "balance_not_explicit"
      : Math.abs(previousClosing - currentOpening) <= 0.01 ? "matched" : "balance_difference";
    return { category, label: previous[0]?.label || current[0]?.label || category, unit,
      previousClosingBalance: previous[0]?.closingBalance ?? null,
      currentOpeningBalance: current[0]?.openingBalance ?? null,
      difference: previousClosing === null || currentOpening === null ? null : Number((currentOpening - previousClosing).toFixed(2)),
      status };
  });
  return {
    schema: "turnigpg.leave-balance-progression.v1",
    previousCompetenceDate, currentCompetenceDate,
    status: !consecutive || !comparisons.length ? "review"
      : comparisons.some(item => item.status !== "matched") ? "review" : "matched",
    comparisons,
    safeguards: { balanceCarriedForward: false, accrualCalculated: false, missingValuesInferred: false },
    note: "Confronto dei soli saldi esplicitamente stampati nei due cedolini consecutivi. Nessun maturato o residuo viene ricostruito."
  };
}
