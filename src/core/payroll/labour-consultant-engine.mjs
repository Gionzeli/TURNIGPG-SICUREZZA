/**
 * Central orchestration layer for the Turni GPG labour/payroll consultant.
 * It composes existing pure engines into one read-only report. It does not
 * persist, mutate source records, invent missing contractual rates or issue
 * legal conclusions.
 */
import { resolveSalaryReference } from "./salary-reference.mjs";
import { adaptParsedPayroll } from "./payroll-ledger-adapter.mjs";
import { summarizeShiftTime } from "./shift-premium-engine.mjs";
import { allocateHv17GpgPremiumMinutes } from "./hv17-gpg-premium-allocation.mjs";
import { analyzeHv17SixPlusOnePlusOne } from "./hv17-6-1-1-overtime.mjs";
import { reconcileShiftAttendance } from "./shift-attendance-reconciliation.mjs";
import { calculateMealVouchersFromShifts } from "./rule-catalog.mjs";
import { compareExpectedPayrollItems } from "./expected-vs-paid.mjs";
import { getHv17SalaryComponents } from "./hv17-salary-tables.mjs";
import { getHv17GpgEconomicRules } from "./hv17-gpg-economic-rules.mjs";
import { calculateHv17GpgFixedAllowances } from "./hv17-gpg-fixed-allowances.mjs";
import { classifyHv17GpgServices } from "./hv17-gpg-service-classification.mjs";
import { classifyGpgRestDays } from "./gpg-rest-cycle.mjs";
import { analyzeGpgSixPlusOnePlusOne } from "./gpg-six-plus-one-plus-one-cycle.mjs";
import { calculateHv17WorkedWeeklyRest } from "./hv17-worked-weekly-rest.mjs";
import { summarizePayrollWithholdings } from "./payroll-tax-summary.mjs";
import { calculateInpsContributions } from "./inps-contribution-calculation.mjs";
import { calculateIrpefGrossAnnual, calculatePugliaRegionalSurchargeAnnual, calculateMunicipalSurchargeAnnual } from "./tax-rules-2026.mjs";
import { reconcilePayrollQuantityEvidence } from "./payroll-quantity-evidence.mjs";
import { reconcileWorkedRestQuantityEvidence } from "./payroll-rest-quantity-evidence.mjs";
import { analyzePayrollLines } from "./payroll-line-classifier.mjs";
import { reconcilePayrollLinesWithShiftEvidence } from "./payroll-shift-evidence.mjs";
import { reconcileAbsenceEvidence, reconcileLeaveBalanceProgression } from "./payroll-absence-evidence.mjs";
import { calculateHv17MonthlyFixedEntitlement, calculateHv17FixedAccrualToDate } from "./hv17-monthly-fixed-entitlement.mjs";
import { analyzeHv17GpgPaidPauses } from "./hv17-gpg-paid-pauses.mjs";
import { calculateHv17MonthlySupplements } from "./hv17-monthly-supplements.mjs";
import { DOCUMENT_LEARNING_ARCHIVE } from "../../../document-learning-archive.js";
import { searchHv17Archive, buildHv17InternetResearchLinks } from "./consultant-knowledge-retrieval.mjs";
import { CONSULTANT_TRAINING, buildConsultantTrainingStatus } from "./consultant-training-manual.mjs";


function applicableHv17KnowledgeRules({ section, level, date }) {
  const rules = DOCUMENT_LEARNING_ARCHIVE.knowledgeBase?.rules || [];
  const normalizedLevel = String(level || "").trim().toUpperCase();
  return rules.filter(rule => {
    if (rule.effectiveFrom && date < rule.effectiveFrom) return false;
    if (rule.effectiveTo && date > rule.effectiveTo) return false;
    if (rule.id === "HV17-MINIMI-GPG-2026-12") return section === "gpg" && ["4", "IV"].includes(normalizedLevel);
    if (rule.id === "HV17-MINIMI-FIDUCIARI-2026-12") return section === "security" || section === "portierato";
    if (rule.id === "HV17-ART113-RETRIBUZIONE-MENSILE" || rule.id === "HV17-INDENNITA-PIANTONAMENTO-FISSO-DIURNO-065") return section === "gpg";
    if (["HV17-ART74-PAUSA", "HV17-ART68-6-1-1", "HV17-ART73-RIPOSO-SETTIMANALE", "HV17-ART75-CICLO-CONTINUO"].includes(rule.id)) return section === "gpg";
    return true;
  });
}

const HV17_MONTH_NUMBERS = Object.freeze({
  gennaio:1, febbraio:2, marzo:3, aprile:4, maggio:5, giugno:6,
  luglio:7, agosto:8, settembre:9, ottobre:10, novembre:11, dicembre:12
});
function mergeRosterIntoAttendanceRows(rows, rosterRecords) {
  const byDate = new Map();
  for (const item of Array.isArray(rosterRecords) ? rosterRecords : []) {
    const date = String(item?.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const group = byDate.get(date) || [];
    group.push(item);
    byDate.set(date, group);
  }
  return rows.map(row => {
    const date = String(row?.date || "");
    const status = String(row?.status || "").toLowerCase();
    // Le diciture generate dal parser per una giornata vuota sono segnaposto,
    // non una causale dello statino: non devono impedire l'integrazione del PDF turni.
    const genericStatus = /^(?:nessuna presenza(?: o causale)?(?: indicata| registrata| rilevata| disponibile)?|presenza o causale registrata)$/.test(status);
    const hasSourceEvidence =
      (Number.isFinite(Number(row?.ordinary_hours)) && Number(row.ordinary_hours) > 0) ||
      (Number.isFinite(Number(row?.overtime_hours)) && Number(row.overtime_hours) > 0) ||
      (Number.isFinite(Number(row?.ferie_hours)) && Number(row.ferie_hours) > 0) ||
      (Number.isFinite(Number(row?.paid_leave_hours)) && Number(row.paid_leave_hours) > 0) ||
      (Array.isArray(row?.codes) && row.codes.length > 0) ||
      (status && !genericStatus);
    if (hasSourceEvidence) return row;
    const roster = byDate.get(date) || [];
    const types = new Set(roster.map(item => String(item?.type || "").toLowerCase()));
    const restRole = roster.map(item => String(item?.rest_role || "").toLowerCase());
    const compensatoryRest = types.has("riposo_compensativo") || restRole.includes("compensatory_rest");
    const weeklyRest = types.has("riposo") || restRole.includes("weekly_rest");
    if (compensatoryRest) {
      return { ...row, codes: [...(Array.isArray(row.codes) ? row.codes : []), "RIPOSO_COMPENSATIVO"], status: "RIPOSO COMPENSATIVO PROGRAMMATO NEL FOGLIO TURNI" };
    }
    if (weeklyRest) {
      return { ...row, codes: [...(Array.isArray(row.codes) ? row.codes : []), "RIPOSO"], status: "RIPOSO SETTIMANALE PROGRAMMATO NEL FOGLIO TURNI" };
    }
    if (types.has("smonto")) {
      return { ...row, codes: [...(Array.isArray(row.codes) ? row.codes : []), "SMONTO"], status: "SMONTO PROGRAMMATO NEL FOGLIO TURNI" };
    }
    if (types.has("ferie")) {
      return { ...row, codes: [...(Array.isArray(row.codes) ? row.codes : []), "FE"], status: "FERIE PROGRAMMATE NEL FOGLIO TURNI" };
    }
    if (types.has("permesso")) {
      return { ...row, codes: [...(Array.isArray(row.codes) ? row.codes : []), "PE"], status: "PERMESSO PROGRAMMATO NEL FOGLIO TURNI" };
    }
    if (types.has("turno")) {
      return { ...row, status: "TURNO PROGRAMMATO NEL FOGLIO TURNI" };
    }
    return row;
  });
}

function deriveMonthlyHoursFromRoster(attendanceData, rosterRecords, month, daysInMonth, scheduleSystem) {
  if (scheduleSystem !== "6+1+1" || !Array.isArray(rosterRecords) || !Array.isArray(attendanceData?.days)) return null;
  const byDate = new Map();
  for (const item of rosterRecords) {
    const date = String(item?.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.slice(0, 7) !== month) return null;
    const group = byDate.get(date) || [];
    group.push(item);
    byDate.set(date, group);
  }
  if (byDate.size !== daysInMonth) return null;
  const allowed = new Set(["turno", "ferie", "permesso", "riposo", "riposo_compensativo", "smonto"]);
  for (const group of byDate.values()) {
    const types = new Set(group.map(item => String(item?.type || "").toLowerCase()));
    if ([...types].some(type => !allowed.has(type))) return null;
    const hasRest = ["riposo", "riposo_compensativo", "smonto"].some(type => types.has(type));
    const hasScheduledActivity = ["turno", "ferie", "permesso"].some(type => types.has(type));
    // A calendar date cannot be both a rest day and a scheduled work/paid-leave
    // day for monthly-hours reconstruction. Partial-day cases need explicit
    // attendance quantities; the roster alone must not resolve the conflict.
    if (hasRest && hasScheduledActivity) return null;
  }
  const attendanceByDate = new Map(attendanceData.days.map(day => [String(day?.date || ""), day]));
  const ferieDates = [...byDate.entries()].filter(([, group]) => group.some(item => String(item?.type || "").toLowerCase() === "ferie")).map(([date]) => date);
  if (!ferieDates.length) return null;
  const dailyFerieHours = ferieDates.map(date => Number(attendanceByDate.get(date)?.ferie_hours));
  if (dailyFerieHours.some(value => !Number.isFinite(value) || value <= 0)) return null;
  const standardDayHours = dailyFerieHours[0];
  if (dailyFerieHours.some(value => Math.abs(value - standardDayHours) > 0.01)) return null;
  const scheduledWorkDates = [...byDate.entries()].filter(([date, group]) => {
    const types = new Set(group.map(item => String(item?.type || "").toLowerCase()));
    if (types.has("turno") || types.has("ferie")) return true;
    return types.has("permesso") && Number(attendanceByDate.get(date)?.paid_leave_hours) > 0;
  }).map(([date]) => date);
  if (!scheduledWorkDates.length) return null;
  const value = Number((scheduledWorkDates.length * standardDayHours).toFixed(2));
  return {
    value,
    source: "programmazione completa 6+1+1 e ore giornaliere di ferie verificate nello statino",
    scheduledWorkDays: scheduledWorkDates.length,
    standardDayHours
  };
}

function verifiedHv17AttendanceRegister(attendanceData, attendanceRecords, competenceDate, payrollMonthlyHoursEvidence = null, rosterRecords = [], scheduleSystem = null) {
  const month = String(competenceDate || "").slice(0, 7);
  const [yearText, monthText] = month.split("-");
  const monthNumber = Number(monthText);
  const monthName = Object.keys(HV17_MONTH_NUMBERS).find(name => HV17_MONTH_NUMBERS[name] === monthNumber);
  const daysInMonth = monthName ? new Date(Date.UTC(Number(yearText), monthNumber, 0)).getUTCDate() : 0;
  const periodMatch = String(attendanceData?.period || "").toLowerCase().match(/(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\s+(20\d{2})/);
  const period = periodMatch ? Number(periodMatch[2]) + "-" + String(HV17_MONTH_NUMBERS[periodMatch[1]]).padStart(2, "0") : "";
  const sourceRows = Array.isArray(attendanceData?.days) ? attendanceData.days : attendanceRecords;
  const rows = Array.isArray(sourceRows) ? mergeRosterIntoAttendanceRows(sourceRows, rosterRecords) : sourceRows;
  const incomplete = note => ({ coverageComplete:false, coveragePeriod:month, days:[], note });
  if (!daysInMonth || period !== month || !Array.isArray(rows) || rows.length === 0) {
    return incomplete("Lo statino non identifica e copre tutte le giornate della competenza. Non considero le righe mancanti come riposi.");
  }
  const byDate = new Map();
  let ordinaryHours = 0, paidHours = 0;
  for (const row of rows) {
    const date = String(row?.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.slice(0,7) !== month || byDate.has(date)) {
      return incomplete("Lo statino contiene date duplicate, non valide o fuori competenza.");
    }
    const codes = (Array.isArray(row.codes) ? row.codes : []).map(value => String(value).toUpperCase());
    const words = [row.causale,row.reason,row.type,row.label,row.description,row.status].filter(Boolean).join(" ").toUpperCase();
    const ordinary = Number(row.ordinary_hours);
    const overtime = Number(row.overtime_hours);
    const ferie = Number(row.ferie_hours);
    const paidLeave = Number(row.paid_leave_hours);
    const unpaidDays = Number(row.unpaidDays ?? row.unpaid_days);
    const unpaidHours = Number(row.unpaidHours ?? row.unpaid_hours);
    const isWorked = (Number.isFinite(ordinary) && ordinary > 0) || (Number.isFinite(overtime) && overtime > 0);
    const isFerie = codes.includes("FE") || /\bFERIE\b/.test(words) || (Number.isFinite(ferie) && ferie > 0);
    const isPaidLeave = codes.some(code => ["PE","ROL","PERMESSO","PERMESSI"].includes(code)) || /\b(PERMESSO|PERMESSI|ROL|EX FESTIVITA)\b/.test(words);
    const isPaidRest = /\b(RIPOSO|RIP|SMONTO|FESTIVITA|FESTIVO|CONGEDO MATRIMONIALE)\b/.test(words) ||
      codes.some(code => ["RIPOSO","RIP","SMONTO","FESTIVITA","FESTIVO"].includes(code));
    const hasUnpaidDay = (Number.isFinite(unpaidDays) && unpaidDays > 0) ||
      /\b(ANR|ASSENZA NON RETRIBUITA|ASPETTATIVA NON RETRIBUITA)\b/.test(words);
    const isUnpaid = hasUnpaidDay || (Number.isFinite(unpaidHours) && unpaidHours > 0);
    if (hasUnpaidDay && (isWorked || isFerie || isPaidLeave || isPaidRest)) {
      return incomplete("La stessa giornata risulta contemporaneamente retribuita e di assenza non retribuita: controllo manuale necessario.");
    }
    const hasExplicitPayCause = isWorked || isFerie || isPaidLeave || isPaidRest || isUnpaid;
    if (Number.isFinite(ordinary) && ordinary > 0) ordinaryHours += ordinary;
    if (Number.isFinite(ferie) && ferie > 0) paidHours += ferie;
    if (Number.isFinite(paidLeave) && paidLeave > 0) paidHours += paidLeave;
    byDate.set(date, {
      ...row,
      unpaidDays: Number.isFinite(unpaidDays) && unpaidDays > 0 ? unpaidDays :
        (isUnpaid && !isWorked && !Number.isFinite(unpaidHours) ? 1 : 0),
      unpaidHours: Number.isFinite(unpaidHours) && unpaidHours > 0 ? unpaidHours : 0,
      fixedPayDayUnits: hasExplicitPayCause
        ? ((isWorked || isFerie || isPaidLeave || isPaidRest) ? 1 : (hasUnpaidDay ? 0 : null))
        : null
    });
  }
  const hasFullDateCoverage = byDate.size === daysInMonth &&
    Array.from({ length: daysInMonth }, (_, index) => month + "-" + String(index + 1).padStart(2, "0"))
      .every(date => byDate.has(date));
  const attendanceHours = Number(attendanceData?.contractedMonthlyHours ?? attendanceData?.requiredOrdinaryHours);
  const payrollHours = Number(payrollMonthlyHoursEvidence?.value);
  const hasAttendanceHours = Number.isFinite(attendanceHours) && attendanceHours > 0;
  const hasVerifiedPayrollHours = payrollMonthlyHoursEvidence?.verified === true &&
    Number.isFinite(payrollHours) && payrollHours > 0;
  const rosterDerivedHours = deriveMonthlyHoursFromRoster(attendanceData, rosterRecords, month, daysInMonth, scheduleSystem);
  const requiredHours = hasAttendanceHours ? attendanceHours : hasVerifiedPayrollHours ? payrollHours : rosterDerivedHours?.value ?? NaN;
  const requiredHoursSource = hasAttendanceHours ? "statino/registro contrattuale" :
    hasVerifiedPayrollHours ? "voce ORE CCNL stampata nel cedolino" :
    rosterDerivedHours?.source || null;
  const totalCoveredHours = ordinaryHours + paidHours;
  const hasVerifiedMonthlyHours = Number.isFinite(requiredHours) && requiredHours > 0;
  const coverageComplete = hasFullDateCoverage && hasVerifiedMonthlyHours &&
    totalCoveredHours + 0.01 >= requiredHours &&
    [...byDate.values()].every(day => day.fixedPayDayUnits !== null);
  const hasUnclassifiedDays = [...byDate.values()].some(day => day.fixedPayDayUnits === null);
  const note = coverageComplete
    ? "Registro mensile completo: tutte le date hanno una presenza o una causale esplicita e le ore ordinarie/assenze retribuite raggiungono il riferimento mensile (" + requiredHoursSource + ")."
    : hasUnclassifiedDays
      ? "Ci sono giornate senza ore né causale leggibile: non le classifico automaticamente come riposi retribuiti. Il progressivo si ferma prima della prima giornata ambigua."
      : !hasFullDateCoverage
        ? "Lo statino non identifica e copre tutte le giornate della competenza. Le giornate mancanti restano non classificate e il progressivo si ferma alla prima data mancante."
        : !hasVerifiedMonthlyHours
          ? "Manca il monte ore contrattuale effettivo previsto per questo mese. Posso usare il valore del registro, la voce ORE CCNL del cedolino oppure ricostruirlo da una programmazione mensile completa con ore giornaliere di ferie verificate. Il divisore 173 non dimostra da solo il completamento dell'orario mensile. Le quote giornaliere esplicite restano utilizzabili per il progressivo prudenziale."
          : totalCoveredHours + 0.01 < requiredHours
            ? "Le ore ordinarie e le assenze retribuite leggibili sono inferiori al monte ore contrattuale previsto: il totale mensile resta da verificare."
            : "Una o più giornate non hanno una causale retributiva esplicita.";
  return {
    coverageComplete, coveragePeriod:month, days:[...byDate.values()].sort((a,b) => a.date.localeCompare(b.date)),
    requiredHours: hasVerifiedMonthlyHours ? requiredHours : null,
    requiredHoursSource: hasVerifiedMonthlyHours ? requiredHoursSource : null,
    note
  };
}

const WORKED_SHIFT_TYPES = new Set(["turno", "turno_riposo", "riposo_lavorato", "riposo_compensativo_lavorato"]);

function isWorkedShift(item) {
  const type = String(item?.type || "turno").toLowerCase();
  return WORKED_SHIFT_TYPES.has(type) ||
    ((item?.rest_worked === true || item?.is_rest_not_enjoyed === true) && ["weekly_rest", "compensatory_rest"].includes(item?.rest_role));
}

function normalizeEmploymentDate(value) {
  if (value == null || value === "") return null;
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const italian = raw.match(/^(\d{1,2})[\/. -](\d{1,2})[\/. -](\d{4})$/);
  if (italian) return italian[3] + "-" + italian[2].padStart(2, "0") + "-" + italian[1].padStart(2, "0");
  return null;
}

function money(cents) {
  return cents == null ? null : Number((cents / 100).toFixed(2));
}

function euroAmountToCents(value) {
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value * 100) : null;
  if (typeof value !== "string" || !value.trim()) return null;
  let raw = value.trim().replace(/[€\s\u00a0]/g, "");
  if (/^-?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(raw)) raw = raw.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d+,\d{1,2}$/.test(raw)) raw = raw.replace(",", ".");
  else if (!/^-?\d+(?:\.\d{1,2})?$/.test(raw)) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
}

function compareOfficialPayrollMonths(currentPayroll, previousPayroll, competenceDate) {
  if (!previousPayroll?.summary) return { status: "previous_month_not_available", previousCompetence: null, items: [] };
  const labels = [
    ["grossCompetence", "Totale competenze"],
    ["totalWithholding", "Totale trattenute"],
    ["netPay", "Netto del mese"]
  ];
  const items = labels.map(([key, label]) => {
    const currentCents = euroAmountToCents(currentPayroll?.summary?.[key]);
    const previousCents = euroAmountToCents(previousPayroll?.summary?.[key]);
    return {
      key, label,
      current: currentCents === null ? null : money(currentCents),
      previous: previousCents === null ? null : money(previousCents),
      difference: currentCents === null || previousCents === null ? null : money(currentCents - previousCents),
      status: currentCents === null || previousCents === null ? "missing_official_total" : "compared"
    };
  });
  return {
    status: items.some(item => item.status === "compared") ? (items.some(item => item.status !== "compared") ? "partially_compared" : "compared") : "incomplete",
    previousCompetence: previousPayroll.competenceDate || null,
    currentCompetence: competenceDate,
    items,
    note: "Confronto dei totali ufficiali letti dai due cedolini archiviati. Le variazioni descrivono differenze tra mesi e non dimostrano da sole errori o importi dovuti."
  };
}

/**
 * Build a unified employment/payroll review.
 * Required: section, level, competenceDate. Sources are passed in explicitly.
 */
export function buildLabourConsultantReport({
  ccnl = "HV17",
  section,
  level,
  competenceDate,
  analysisAsOfDate = null,
  analysisAsOfTime = null,
  salaryComponents = [],
  senioritySteps = null,
  fasivContributionStatus = "unknown",
  inpsTaxableBase = null,
  inpsYearToDateContributionBase = null,
  inpsContributionProfile = null,
  annualTaxableIncome = null,
  municipalTaxProfile = null,
  shifts = [],
  attendance = [],
  parsedPayroll = null,
  expectedPayrollItems = [],
  scheduleSystem = null,
  authorizedOvertimeDates = [],
  holidays = [],
  workedRestRecords = [],
  premiumAllocations = [],
  previousReport = null,
  employmentStartDate = null,
  employmentEndDate = null,
  excludedSupplementMonths = []
} = {}) {
  if (!["gpg", "security", "portierato"].includes(section)) {
    throw new TypeError("section must be gpg, security or portierato");
  }
  if (!String(level || "").trim()) throw new TypeError("level is required");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(competenceDate || ""))) {
    throw new TypeError("competenceDate must be YYYY-MM-DD");
  }
  if (!Array.isArray(shifts) || !Array.isArray(attendance) || !Array.isArray(salaryComponents)) {
    throw new TypeError("shifts, attendance and salaryComponents must be arrays");
  }

  // Consultazione obbligatoria dell'archivio prima di qualsiasi calcolo.
  const contractKnowledge = ccnl === "HV17"
    ? searchHv17Archive({
        query: "regole contrattuali retribuzione orario straordinario riposo settimanale riposo compensativo ferie permessi indennita notturno domenicale festivo",
        section, level, date: competenceDate,
        article: "CCNL HV17 6+1+1 art. 68 art. 73 art. 74 art. 75 art. 108 art. 113 art. 115"
      })
    : { searched: false, status: "not_applicable", results: [], externalResearchRequired: false };
  const internetResearchLinks = contractKnowledge.externalResearchRequired
    ? buildHv17InternetResearchLinks({
        query: "regole contrattuali retribuzione orario straordinario riposo settimanale riposo compensativo",
        article: "CCNL HV17 6+1+1 art. 68 art. 73",
        section, date: competenceDate
      })
    : [];

  const applicableKnowledgeRules = ccnl === "HV17"
    ? applicableHv17KnowledgeRules({ section, level, date: competenceDate })
    : [];
  const archivedDivisorRule = applicableKnowledgeRules.find(rule => rule.id === "HV17-ART115-DIVISORI");
  // Le regole contrattuali vengono lette dall'archivio versionato: i motori
  // specialistici non devono sostituirle con soglie o formule autonome.
  const archivedMonthlyFixedRule = applicableKnowledgeRules.find(rule => rule.id === "HV17-ART113-RETRIBUZIONE-MENSILE");
  const archivedThirteenthRule = applicableKnowledgeRules.find(rule => rule.id === "HV17-ART64-MENSILITA-AGGIUNTIVE");
  const archivedMaturityRule = applicableKnowledgeRules.find(rule => rule.id === "HV17-MENSILITA-AGGIUNTIVE");
  const archivedDayRiskRule = applicableKnowledgeRules.find(rule => rule.id === "HV17-INDENNITA-PIANTONAMENTO-FISSO-DIURNO-065");
  const dailyDivisor = Number(archivedDivisorRule?.divisors?.daily);
  const hourlyDivisor = Number(archivedDivisorRule?.divisors?.hourly);
  const validDailyDivisor = Number.isFinite(dailyDivisor) && dailyDivisor > 0 ? dailyDivisor : null;
  const validHourlyDivisor = Number.isFinite(hourlyDivisor) && hourlyDivisor > 0 ? hourlyDivisor : null;
  const archivedWeeklyRestRule = applicableKnowledgeRules.find(rule => rule.id === "HV17-ART73-RIPOSO-SETTIMANALE");
  const archivedWeeklyRestRules = archivedWeeklyRestRule?.formula ? [
    { id: archivedWeeklyRestRule.id + "-ENTRO-7", code: "worked_rest_recovery_by_day7", amount: archivedWeeklyRestRule.formula.recoveryWithinSevenDaysPercent, unit: "PERCENT", status: "source_verified", effectiveFrom: archivedWeeklyRestRule.effectiveFrom, effectiveTo: archivedWeeklyRestRule.effectiveTo, source: archivedWeeklyRestRule.source },
    { id: archivedWeeklyRestRule.id + "-OLTRE-7", code: "worked_rest_recovery_after_day7", amount: archivedWeeklyRestRule.formula.recoveryAfterSevenConsecutiveWorkDaysPercent, unit: "PERCENT", status: "source_verified", effectiveFrom: archivedWeeklyRestRule.effectiveFrom, effectiveTo: archivedWeeklyRestRule.effectiveTo, source: archivedWeeklyRestRule.source }
  ] : null;
  const catalogComponents = ccnl === "HV17"
    ? getHv17SalaryComponents({ section, level, date: competenceDate, senioritySteps, fasivContributionStatus })
    : [];
  const usableSuppliedComponents = salaryComponents.filter(item =>
    item && (item.status === "source_verified" || item.status === "user_confirmed" || item.status === "pending_verification")
  );
  const salary = resolveSalaryReference(
    { ccnl, section, level, date: competenceDate },
    [...catalogComponents, ...usableSuppliedComponents]
  );

  const serviceClassifiedShifts = section === "gpg" ? classifyHv17GpgServices(shifts) : shifts;
  // Classifica soltanto le causali e le conferme presenti nei dati del collaboratore.
  const restCycle = section === "gpg"
    ? classifyGpgRestDays(serviceClassifiedShifts)
    : [];
  const gpgCycleAnalysis = section === "gpg" ? analyzeGpgSixPlusOnePlusOne(restCycle) : { status: "not_applicable", cycles: [], ambiguousDates: [] };
  // The source PDF can split one calendar day into multiple postazioni.
  // Rest-cycle totals must count dates, not rows/segments.
  const datesForRole = role => [...new Set(restCycle
    .filter(shift => shift.rest_role === role && shift.date)
    .map(shift => shift.date))];
  const weeklyRestDates = datesForRole("weekly_rest");
  const smontoDates = datesForRole("smonto");
  const compensatoryRestDates = datesForRole("compensatory_rest");
  const unspecifiedRestDates = datesForRole("rest_unspecified");
  const weeklyWorkedDates = [...new Set(restCycle
    .filter(shift => shift.rest_role === "weekly_rest" && shift.rest_worked === true && shift.date)
    .map(shift => shift.date))];
  const compensatoryWorkedDates = [...new Set(restCycle
    .filter(shift => shift.rest_role === "compensatory_rest" && shift.rest_worked === true && shift.date)
    .map(shift => shift.date))];
  const restSummary = {
    weeklyRestDays: weeklyRestDates.length,
    smontoDays: smontoDates.length,
    compensatoryRestDays: compensatoryRestDates.length,
    unspecifiedRestDays: unspecifiedRestDates.length,
    weeklyRestWorkedDays: weeklyWorkedDates.length,
    compensatoryRestWorkedDays: compensatoryWorkedDates.length,
    unspecifiedRestWorkedDays: [...new Set(restCycle.filter(shift => shift.rest_role === "rest_unspecified" && shift.rest_worked === true && shift.date).map(shift => shift.date))].length
  };

  const classifiedShifts = section === "gpg" ? restCycle : shifts;
  const workedShifts = classifiedShifts.filter(item => item && isWorkedShift(item));
  const shiftDays = workedShifts.filter(item => item.start_time && item.end_time);
  const suppliedAnalysisTime = analysisAsOfTime ? new Date(analysisAsOfTime) : null;
  const localToday = suppliedAnalysisTime && Number.isFinite(suppliedAnalysisTime.getTime()) ? suppliedAnalysisTime : new Date();
  const localTodayIso = String(analysisAsOfDate || [
    localToday.getFullYear(),
    String(localToday.getMonth() + 1).padStart(2, "0"),
    String(localToday.getDate()).padStart(2, "0")
  ].join("-"));
  const competenceMonth = String(competenceDate).slice(0, 7);
  const todayMonth = localTodayIso.slice(0, 7);
  const daysInCompetenceMonth = new Date(Date.UTC(
    Number(competenceMonth.slice(0, 4)), Number(competenceMonth.slice(5, 7)), 0
  )).getUTCDate();
  const timeAccrualCutoff = competenceMonth < todayMonth
    ? competenceMonth + "-" + String(daysInCompetenceMonth).padStart(2, "0")
    : competenceMonth > todayMonth
      ? null
      : /^\d{4}-\d{2}-\d{2}$/.test(localTodayIso) ? localTodayIso : null;
  // A future competence has no accrued shifts yet. For secondary checks that
  // require a valid as-of date, use today rather than the future month start.
  const evidenceAccrualCutoff = timeAccrualCutoff ||
    (competenceMonth > todayMonth ? localTodayIso : competenceDate);
  const localTodayMinute = localToday.getHours() * 60 + localToday.getMinutes();
  const applyLiveClockCutoff = localTodayIso === [
    localToday.getFullYear(),
    String(localToday.getMonth() + 1).padStart(2, "0"),
    String(localToday.getDate()).padStart(2, "0")
  ].join("-");
  const timeAnalysis = timeAccrualCutoff ? shiftDays
    .filter(shift => String(shift.date || "") <= timeAccrualCutoff)
    .map(shift => {
      const summary = summarizeShiftTime(shift, { holidays });
      // For the current day, count only the part of a shift that has actually
      // elapsed. A future shift scheduled later today is not worked time yet.
      const segments = summary.segments
        .filter(segment => segment.calendarDate.startsWith(competenceMonth) && segment.calendarDate <= timeAccrualCutoff)
        .map(segment => {
          if (!applyLiveClockCutoff || segment.calendarDate !== localTodayIso) return segment;
          const elapsedEnd = Math.min(segment.endMinute, localTodayMinute);
          return { ...segment, minutes: Math.max(0, elapsedEnd - segment.startMinute) };
        })
        .filter(segment => segment.minutes > 0);
      return {
        date: shift.date,
        post: shift.post || "",
        type: shift.type || "turno",
        ...summary,
        segments,
        totalMinutes: segments.reduce((sum, segment) => sum + segment.minutes, 0),
        nightMinutes: segments.filter(segment => segment.night).reduce((sum, segment) => sum + segment.minutes, 0),
        sundayMinutes: segments.filter(segment => segment.sunday).reduce((sum, segment) => sum + segment.minutes, 0),
        holidayMinutes: segments.filter(segment => segment.holiday).reduce((sum, segment) => sum + segment.minutes, 0)
      };
    }).filter(day => day.totalMinutes > 0) : [];
  const timeTotals = timeAnalysis.reduce((totals, day) => {
    totals.workedMinutes += day.totalMinutes;
    totals.nightMinutes += day.nightMinutes;
    totals.sundayMinutes += day.sundayMinutes;
    totals.holidayMinutes += day.holidayMinutes;
    return totals;
  }, { workedMinutes: 0, nightMinutes: 0, sundayMinutes: 0, holidayMinutes: 0 });
  const scheduledWorkedRestDates = [...new Set(restCycle
    .filter(shift => shift?.rest_worked === true && ["weekly_rest", "compensatory_rest", "rest_unspecified"].includes(shift?.rest_role) && shift?.date)
    .map(shift => shift.date))].sort();
  const scheduledWorkedRestDateSet = new Set(scheduledWorkedRestDates);
  // A rest day is counted as worked only when the live, elapsed-time register
  // contains actual minutes for that date. Future scheduled shifts stay separate.
  const workedRestDates = timeAnalysis
    .filter(day => scheduledWorkedRestDateSet.has(day.date) && day.totalMinutes > 0)
    .map(day => day.date).sort();
  const workedRestDateSet = new Set(workedRestDates);
  const workedRestMinutes = timeAnalysis
    .filter(day => workedRestDateSet.has(day.date))
    .reduce((sum, day) => sum + day.totalMinutes, 0);
  const scheduledWorkedRestMinutes = shiftDays
    .filter(shift => String(shift.date || "") > timeAccrualCutoff && workedRestDateSet.has(shift.date))
    .reduce((sum, shift) => {
      const summary = summarizeShiftTime(shift, { holidays });
      return sum + summary.segments
        .filter(segment => segment.calendarDate.startsWith(competenceMonth))
        .reduce((minutes, segment) => minutes + segment.minutes, 0);
    }, 0);
  Object.assign(restSummary, {
    workedRestDates,
    scheduledWorkedRestDates,
    workedRestDays: workedRestDates.length,
    workedRestMinutes,
    workedRestHours: Number((workedRestMinutes / 60).toFixed(2)),
    scheduledWorkedRestMinutes,
    scheduledWorkedRestHours: Number((scheduledWorkedRestMinutes / 60).toFixed(2))
  });

  const premiumSegments = timeAnalysis.flatMap((day, dayIndex) => day.segments.map((segment, segmentIndex) => ({
    id: `shift-${dayIndex}-${segmentIndex}`,
    startMinute: segment.startMinute,
    endMinute: segment.endMinute,
    sunday: segment.sunday === true,
    holiday: segment.holiday === true,
    night: segment.night === true
  })));
  const contractRules = ccnl === "HV17" && section === "gpg"
    ? getHv17GpgEconomicRules({ date: competenceDate })
    : [];
  const sundayRule = contractRules.find(rule =>
    rule.code === "sunday_allowance" && rule.status === "source_verified" &&
    rule.unit === "EUR_PER_HOUR" && Number.isFinite(rule.amount) && rule.amount >= 0
  );
  const premiumAllocation = section === "gpg" && ccnl === "HV17"
    ? allocateHv17GpgPremiumMinutes({
        segments: premiumSegments,
        allocations: premiumAllocations,
        sundayRateCentsPerHour: sundayRule ? Math.round(sundayRule.amount * 100) : null
      })
    : { status: "not_applicable", premiumMinutes: {}, allocatedPremiumMinutes: 0, lines: [], sunday: { minutes: 0, amountCents: 0, status: "not_applicable", cumulationStatus: "not_applicable" } };

  // HV17 art. 68: for GPG on the 6+1+1 system, ordinary daily time is 7h15.
  // Candidates above this limit still require authorization, recovery and agreement checks.
  const verifiedDailyContractMinutes = ccnl === "HV17" && section === "gpg" && scheduleSystem === "6+1+1"
    ? 7 * 60 + 15
    : null;
  const overtime = analyzeHv17SixPlusOnePlusOne({
    shifts: workedShifts,
    scheduleSystem,
    dailyContractMinutes: verifiedDailyContractMinutes,
    authorizedOvertimeDates
  });
  const attendanceRecords = attendance.length ? attendance : (Array.isArray(parsedPayroll?.attendance?.days) ? parsedPayroll.attendance.days : []);
  const attendanceCheck = attendanceRecords.length
    ? reconcileShiftAttendance({ shifts, attendance: attendanceRecords })
    : { status: "not_provided", comparedDayCount: 0, days: [], totals: null };
  const payroll = parsedPayroll
    ? adaptParsedPayroll(parsedPayroll)
    : { status: "not_provided", reconciliation: null, warnings: [] };
  const mealVouchers = calculateMealVouchersFromShifts({ section, shifts });
  const taxSummary = summarizePayrollWithholdings(payroll.lines || [], payroll.summary?.totalWithholding ?? null);
  const previousPayrollForComparison = previousReport?.payroll
    ? { ...previousReport.payroll, competenceDate: previousReport.competenceDate || previousReport.generatedFor?.competenceDate || previousReport.payroll.competenceDate || null }
    : null;
  const monthComparison = compareOfficialPayrollMonths(payroll, previousPayrollForComparison, competenceDate);
  const annualTax = annualTaxableIncome == null ? { status: "not_provided", irpefGross: null, regionalPuglia: null, municipal: null } : {
    status: "calculated_with_pending_items",
    irpefGross: calculateIrpefGrossAnnual(annualTaxableIncome),
    regionalPuglia: calculatePugliaRegionalSurchargeAnnual(annualTaxableIncome),
    municipal: calculateMunicipalSurchargeAnnual(annualTaxableIncome, municipalTaxProfile)
  };
  const inps = calculateInpsContributions({
    taxableBase: inpsTaxableBase,
    competenceDate,
    profile: inpsContributionProfile,
    yearToDateContributionBase: inpsYearToDateContributionBase,
    applyAdditionalOnePercent: true
  });
  const payrollLineAnalysis = analyzePayrollLines(payroll.lines || []);
  const payrollShiftEvidence = reconcilePayrollLinesWithShiftEvidence({ payrollLineAnalysis, time: { totals: timeTotals, days: timeAnalysis }, restCycle: { totals: restSummary } });
  const payrollRestQuantityEvidence = reconcileWorkedRestQuantityEvidence({
    payrollLines: payroll.lines || [],
    shifts: restCycle.filter(shift => shift?.date && workedRestDateSet.has(shift.date))
  });
  const payrollQuantityEvidence = reconcilePayrollQuantityEvidence({
    payrollLines: payroll.lines || [],
    overtimeAnalysis: overtime,
    attendance: parsedPayroll?.attendance || attendanceRecords,
    scheduleSystem
  });
  const payrollAbsenceEvidence = reconcileAbsenceEvidence({ payrollLineAnalysis, attendance: attendanceRecords, shifts });
  const payrollAbsenceProgression = previousReport?.generatedFor?.competenceDate && previousReport?.payrollAbsenceEvidence
    ? reconcileLeaveBalanceProgression({
        previousCompetenceDate: previousReport.generatedFor.competenceDate,
        currentCompetenceDate: competenceDate,
        previousEvidence: previousReport.payrollAbsenceEvidence,
        currentEvidence: payrollAbsenceEvidence
      })
    : null;
  const inferredRestByDate = new Map();
  const compensatoryDates = [...new Set(restCycle
    .filter(item => item?.rest_role === "compensatory_rest" && item.date)
    .map(item => item.date))].sort();
  const weeklyDates = [...new Set(restCycle
    .filter(item => item?.rest_role === "weekly_rest" && item.date)
    .map(item => item.date))].sort();
  const restDailyDivisor = applicableKnowledgeRules.find(rule => rule.id === "HV17-ART115-DIVISORI")?.divisors?.daily || null;
  const verifiedDailyRateCents = salary.status === "complete" && Number.isSafeInteger(salary.fixedMonthlyCents) && Number.isFinite(restDailyDivisor) && restDailyDivisor > 0
    ? Math.round(salary.fixedMonthlyCents / restDailyDivisor)
    : null;
  // Solo i riposi con minuti effettivamente trascorsi possono generare una voce economica o un confronto con il cedolino.
  for (const shift of restCycle.filter(item => item && item.rest_role === "weekly_rest" && item.rest_worked === true && item.date && workedRestDateSet.has(item.date))) {
    const current = inferredRestByDate.get(shift.date) || {
      workedDate: shift.date, restRole: "weekly_rest", worked: true,
      recoveryCandidates: new Set(), rateCandidates: new Set()
    };
    const explicitRecovery = shift.recovery_date || shift.recoveryDate || null;
    const inferredRecoveryCandidates = compensatoryDates.filter(date => {
      const days = Math.round((Date.parse(date + "T00:00:00.000Z") - Date.parse(shift.date + "T00:00:00.000Z")) / 86400000);
      const interveningWeeklyRest = weeklyDates.some(weeklyDate => weeklyDate > shift.date && weeklyDate < date);
      return days >= 0 && days <= 7 && !interveningWeeklyRest;
    });
    if (explicitRecovery) current.recoveryCandidates.add(explicitRecovery);
    else if (inferredRecoveryCandidates.length === 1) current.recoveryCandidates.add(inferredRecoveryCandidates[0]);
    const rate = shift.daily_rate_cents ?? shift.dailyRateCents ?? verifiedDailyRateCents;
    if (rate !== null) current.rateCandidates.add(rate);
    inferredRestByDate.set(shift.date, current);
  }
  const inferredWorkedRestRecords = [...inferredRestByDate.values()].map(item => ({
    workedDate: item.workedDate,
    restRole: item.restRole,
    worked: true,
    recoveryDate: item.recoveryCandidates.size === 1 ? [...item.recoveryCandidates][0] : null,
    dailyRateCents: item.rateCandidates.size === 1 ? [...item.rateCandidates][0] : null
  }));
  // Explicit records enrich/override inferred shift evidence by date; they do not
  // suppress other worked weekly-rest dates found in the turn schedule.
  const elapsedExplicitRestRecords = workedRestRecords.filter(record => record?.workedDate && workedRestDateSet.has(record.workedDate));
  const explicitRestByDate = new Map(elapsedExplicitRestRecords.map(record => [record.workedDate, record]));
  const combinedWorkedRestRecords = inferredWorkedRestRecords.map(record =>
    explicitRestByDate.has(record.workedDate) ? { ...record, ...explicitRestByDate.get(record.workedDate) } : record
  );
  for (const record of elapsedExplicitRestRecords) {
    if (!combinedWorkedRestRecords.some(item => item.workedDate === record.workedDate)) combinedWorkedRestRecords.push(record);
  }
  const workedWeeklyRest = ccnl === "HV17" && section === "gpg"
    ? calculateHv17WorkedWeeklyRest({ records: combinedWorkedRestRecords, competenceDate, rules: archivedWeeklyRestRules })
    : { status: "not_applicable", lines: [], totalCents: 0, total: 0, pendingCount: 0, note: "Calcolo disponibile soltanto per GPG HV17." };
  const fixedAllowances = ccnl === "HV17" && section === "gpg"
    ? calculateHv17GpgFixedAllowances({ shifts: workedShifts, competenceDate, holidays, archivedDayRiskRule })
    : { status: "not_applicable", items: [], pending: [], totalCents: 0, total: 0, note: "Indennità fisse disponibili soltanto per GPG HV17." };
  const archivedPauseRule = applicableKnowledgeRules.find(rule => rule.id === "HV17-ART74-PAUSA");
  const paidPauses = ccnl === "HV17" && section === "gpg"
    ? analyzeHv17GpgPaidPauses({ shifts: workedShifts.filter(shift => String(shift?.date || "") <= evidenceAccrualCutoff), competenceDate, rule: archivedPauseRule })
    : { status: "not_applicable", items: [], pending: [], requiredDays: 0, pendingCount: 0, requiredMinutes: 0 };
  let monthlySupplements = ccnl === "HV17"
    ? calculateHv17MonthlySupplements({
        asOfDate: evidenceAccrualCutoff,
        monthlyBaseCents: salary.basePayCents !== null && Number.isSafeInteger(salary.fixedMonthlyCents) ? salary.fixedMonthlyCents : null,
        monthlyBaseComplete: salary.status === "complete",
        pendingSalaryComponents: (salary.pendingComponents || []).map(item => item.code),
        employmentStartDate: normalizeEmploymentDate(employmentStartDate || parsedPayroll?.values?.data_assunzione || parsedPayroll?.profile?.employmentStartDate),
        employmentEndDate: normalizeEmploymentDate(employmentEndDate || parsedPayroll?.values?.data_cessazione || parsedPayroll?.profile?.employmentEndDate),
        excludedMonths: excludedSupplementMonths,
        archivedRule: archivedThirteenthRule,
        archivedMaturityRule
      })
    : { status: "not_applicable", thirteenth: null, fourteenth: null };
  const componentLabels = { base_pay: "Paga base", seniority_step: "Scatti di anzianità", fixed_allowance: "Indennità fissa", personal_allowance: "Superminimo / assegno personale" };
  const calculatedAllowanceExpectations = [...fixedAllowances.items.filter(item => !["sunday_allowance", "risk_allowance_fixed_day"].includes(item.code)).reduce((map, item) => {
    const current = map.get(item.code) || { code: item.code, label: item.label, amountCents: 0, dates: [], evidence: [] };
    current.amountCents += item.amountCents;
    current.dates.push(item.date);
    current.evidence.push(item.evidence);
    map.set(item.code, current);
    return map;
  }, new Map()).values()].map(item => ({
    ...item,
    id: "calculated-" + item.code + "-" + competenceDate,
    ccnl, section, level: String(level),
    status: "source_verified",
    effectiveFrom: competenceDate,
    evidence: "Calcolo da turni effettivi e regola HV17 verificata. Date: " + [...new Set(item.dates)].sort().join(", ") + ". " + [...new Set(item.evidence)].join(" ")
  }));
  const calculatedWorkedRestLines = workedWeeklyRest.lines.filter(line => line.status === "calculated");
  const workedRestExpectation = calculatedWorkedRestLines.length ? [{
    id: "calculated-worked-weekly-rest-" + competenceDate,
    code: "worked_weekly_rest_premium",
    label: "Maggiorazione riposo settimanale lavorato",
    amountCents: calculatedWorkedRestLines.reduce((sum, line) => sum + line.amountCents, 0),
    ccnl, section, level: String(level),
    status: "source_verified",
    effectiveFrom: competenceDate,
    evidence: "Calcolo basato su riposo settimanale lavorato esplicito, recupero effettivo e paga giornaliera verificata. Date: " +
      calculatedWorkedRestLines.map(line => line.workedDate).join(", ") +
      ". Regole: " + [...new Set(calculatedWorkedRestLines.map(line => line.ruleId))].join(", ")
  }] : [];
  const salaryObservedFields = { base_pay: "paga_base", seniority_step: "scatti" };
  const salaryReconciliationItems = salary.components.map(component => {
    const field = salaryObservedFields[component.code];
    const rawObserved = field ? parsedPayroll?.values?.[field] : null;
    const observedText = String(rawObserved ?? "").trim().replace(/[€\s\u00a0]/g, "");
    const observedNormalized = observedText.includes(",")
      ? observedText.replace(/\./g, "").replace(",", ".")
      : observedText;
    const observed = rawObserved === null || rawObserved === undefined || rawObserved === ""
      ? null
      : (typeof rawObserved === "number" ? rawObserved : Number(observedNormalized));
    const expected = money(component.amountCents);
    const validObserved = Number.isFinite(observed) && observed >= 0 ? observed : null;
    const difference = validObserved === null ? null : Number((validObserved - expected).toFixed(2));
    return {
      code: component.code,
      label: componentLabels[component.code] || component.code,
      expectedMonthly: expected,
      observedMonthly: validObserved,
      difference,
      status: validObserved === null ? "not_provided" : Math.abs(difference) <= 0.01 ? "matched" : "amount_difference",
      evidence: component.evidence || "",
      comparisonBasis: "Riquadro retribuzione mensile del cedolino; non confrontato con le singole righe variabili del mese."
    };
  });
  const knownSalaryCodes = new Set(salary.components.map(component => component.code));
  for (const [code, field] of Object.entries(salaryObservedFields)) {
    if (knownSalaryCodes.has(code)) continue;
    const raw = parsedPayroll?.values?.[field];
    if (raw === null || raw === undefined || raw === "") continue;
    const rawText = String(raw).trim().replace(/[€\s\u00a0]/g, "");
    const normalized = rawText.includes(",") ? rawText.replace(/\./g, "").replace(",", ".") : rawText;
    const observed = typeof raw === "number" ? raw : Number(normalized);
    salaryReconciliationItems.push({
      code,
      label: componentLabels[code] || code,
      expectedMonthly: null,
      observedMonthly: Number.isFinite(observed) && observed >= 0 ? observed : null,
      difference: null,
      status: Number.isFinite(observed) && observed >= 0 ? "observed_only" : "not_provided",
      evidence: "Importo letto dal riquadro retributivo del cedolino; numero di scatti o spettanza non verificati automaticamente.",
      comparisonBasis: "Valore osservato; non usato come importo contrattuale dovuto."
    });
  }
  const sundayAllowanceExpectation = Number.isSafeInteger(premiumAllocation.sunday?.amountCents) &&
      premiumAllocation.sunday.amountCents >= 0 && premiumAllocation.sunday.minutes > 0
    ? [{
        id: "calculated-sunday-allowance-" + competenceDate,
        code: "sunday_allowance",
        label: "Indennità lavoro domenicale",
        amountCents: premiumAllocation.sunday.amountCents,
        ccnl, section, level: String(level),
        status: "source_verified",
        effectiveFrom: competenceDate,
        matchCodes: ["000293"],
        matchLabelIncludes: ["ind lav domenic", "indennita lavoro domenicale", "lavoro domenicale"],
        evidence: "Calcolata sulle ore effettivamente lavorate di domenica (" +
          premiumAllocation.sunday.minutes + " minuti) alla tariffa HV17 verificata di " +
          money(premiumAllocation.sunday.rateCentsPerHour) + " EUR/ora. Il cumulo con maggiorazioni percentuali resta soggetto a verifica contrattuale."
      }]
    : [];
  const mealVoucherExpectation = mealVouchers.count > 0 && Number.isFinite(mealVouchers.total)
    ? [{
        id: "calculated-meal-vouchers-" + competenceDate,
        code: "meal_voucher",
        label: "Buoni pasto",
        amountCents: Math.round(mealVouchers.total * 100),
        domain: "benefit",
        paidField: "benefit",
        matchLabelIncludes: ["buoni pasto", "ticket restaurant", "ticket pasto"],
        status: "user_confirmed",
        effectiveFrom: competenceDate,
        evidence: "Confronto del beneficio configurato e confermato dall'utente (" +
          mealVouchers.count + " giornate × " + money(Math.round(mealVouchers.unitAmount * 100)) +
          " EUR) con la voce beneficio del cedolino. Non è una verifica di spettanza legale."
      }]
    : [];
  const expectedItems = [
    ...calculatedAllowanceExpectations,
    ...workedRestExpectation,
    ...sundayAllowanceExpectation,
    ...mealVoucherExpectation,
    ...expectedPayrollItems
  ];
  const expectedVsPaid = compareExpectedPayrollItems({
    expectedItems,
    paidLines: payroll.lines || [],
    profile: { ccnl, section, level },
    competenceDate
  });

  const alerts = [];
  if (section === "gpg" && gpgCycleAnalysis.status === "review") alerts.push("Sequenza GPG 6+1+1 da verificare: controllare il settimo giorno (riposo o smonto) e l’ottavo giorno (compensativo). Nessuna causale è stata inventata.");
  if (section === "gpg" && gpgCycleAnalysis.ambiguousDates.length) alerts.push("Giornate con causale di riposo ambigua: " + gpgCycleAnalysis.ambiguousDates.join(", ") + ". Serve verifica del turno precedente o conferma manuale.");
  if (salary.status !== "complete") alerts.push("Retribuzione di riferimento incompleta o con componenti da verificare.");
  if (paidPauses.pendingCount > 0) alerts.push("Pause retribuite HV17: risultano turni oltre sei ore consecutive senza evidenza completa della pausa o del recupero entro 30 giorni. Verificare le date indicate.");
  if (monthlySupplements.status === "pending_employment_dates") alerts.push("Ratei di tredicesima e quattordicesima non calcolati: nell’archivio non risultano data di assunzione e data di cessazione, se presente.");
  if (monthlySupplements.status === "pending_base") alerts.push("Ratei di tredicesima e quattordicesima in attesa di una base mensile contrattuale verificata.");
  if (salaryReconciliationItems.some(item => item.status === "amount_difference")) alerts.push("Paga base o scatti letti nel riquadro retributivo non coincidono con il riferimento HV17 per livello e decorrenza.");
  if (overtime.status === "awaiting_verified_daily_parameters") alerts.push("Straordinario non quantificato dai turni: è stato disattivato il vecchio limite fisso di 7 ore e 15 minuti. Serve un parametro orario contrattuale/aziendale verificato e il controllo del ciclo effettivo.");
  if (overtime.status === "analysis_only" && overtime.totalCandidateMinutes > 0) alerts.push("Straordinario candidato: verificare autorizzazione, recuperi e accordi applicabili.");
  if (attendanceCheck.status === "attention" || attendanceCheck.status === "review_required") {
    alerts.push("Il confronto turni/statino richiede verifica.");
  }
  if (payroll.reconciliation?.status === "attention") alerts.push("Il cedolino presenta una differenza aritmetica o di dettaglio.");
  if (payroll.reconciliation?.status === "incomplete") alerts.push("Il cedolino non contiene tutti i totali ufficiali necessari.");
  if (inps.status !== "calculated") alerts.push("Calcolo INPS non completato: manca la base imponibile e/o il profilo contributivo aziendale UniEmens verificato.");
  if (taxSummary.reconciliationStatus === "detail_difference") alerts.push("La somma delle trattenute classificate non coincide con il totale ufficiale: verificare voci non riconosciute o dettaglio incompleto.");
  if (["detail_incomplete", "detail_missing", "official_total_missing"].includes(taxSummary.reconciliationStatus)) {
    alerts.push("Il controllo delle trattenute è incompleto: mancano righe leggibili o il totale ufficiale del cedolino. Nessuna trattenuta mancante viene stimata.");
  }
  if (expectedVsPaid.status === "attention") alerts.push("Una o più voci con importo contrattuale verificato non coincidono con il cedolino o non sono presenti.");
  if (payrollAbsenceEvidence.status === "review") alerts.push("Ferie, permessi, malattia o causali di riposo richiedono un confronto tra cedolino, statino e turni: una o più evidenze non coincidono o mancano.");
  if (payrollAbsenceProgression?.status === "review") alerts.push("Il saldo ferie/permessi non coincide con il mese precedente oppure manca un saldo esplicito: verificare i due cedolini.");
  if (payrollQuantityEvidence.status === "review") alerts.push("Le quantità di straordinario del cedolino/statino non coincidono con i candidati ricavati dai turni: verificare le giornate indicate e le regole aziendali.");
  if (["quantity_difference", "paid_quantity_unreadable", "conflicting_shift_rest_roles"].includes(payrollRestQuantityEvidence.status)) {
    alerts.push("La quantità dei riposi non goduti in cedolino richiede il collegamento alle giornate effettivamente lavorate nel ciclo 6+1+1.");
  }
  if (premiumAllocation.status === "awaiting_explicit_allocation" && timeTotals.workedMinutes > 0) {
    alerts.push("Maggiorazioni percentuali non calcolate: manca l’attribuzione esplicita degli intervalli alle causali contrattuali.");
  }
  if (premiumAllocation.sunday?.status === "pending_verified_rate" && premiumAllocation.sunday.minutes > 0) {
    alerts.push("Indennità domenicale non calcolata: manca una tariffa contrattuale verificata per la data di competenza.");
  }
  if (premiumAllocation.sunday?.cumulationStatus === "pending_contractual_cumulation_review") {
    alerts.push("Indennità domenicale presente insieme a una maggiorazione percentuale: verificare il cumulo contrattuale prima di confermare l’importo complessivo.");
  }
  if (timeTotals.nightMinutes || timeTotals.sundayMinutes || timeTotals.holidayMinutes) {
    alerts.push("Le fasce notturne, domenicali e festive sono classificate in minuti; le maggiorazioni economiche restano subordinate a regole verificate.");
  }

  // Progressivo variabile: considera soltanto voci già maturate entro
  // l'ultima giornata effettivamente lavorata e verificata nello statino.
  // Le date future presenti nel calendario turni non sono retribuzione maturata.
  // fixedAllowances include già l'indennità domenicale: non sommare di nuovo
  // premiumAllocation.sunday, che è una verifica parallela.
  // HV17 art. 113: a full-month fixed entitlement requires a complete,
  // verified daily register. Turn rows alone do not prove monthly coverage.
  const payrollMonthlyHoursValue = Number(parsedPayroll?.values?.ore_mensili);
  const payrollMonthlyHoursLabel = String(parsedPayroll?.evidence?.ore_mensili || "");
  const payrollMonthlyHoursEvidence = /ORE\s+CCNL/i.test(payrollMonthlyHoursLabel) &&
    Number.isFinite(payrollMonthlyHoursValue) && payrollMonthlyHoursValue > 0
      ? { value: payrollMonthlyHoursValue, verified: true }
      : null;
  const verifiedAttendanceRegister = verifiedHv17AttendanceRegister(
    parsedPayroll?.attendance || null, attendanceRecords, competenceDate, payrollMonthlyHoursEvidence, restCycle, scheduleSystem
  );
  const monthlyFixedEntitlement = calculateHv17MonthlyFixedEntitlement({
    monthlyFixedCents: salary.fixedMonthlyCents,
    competenceDate,
    attendance: verifiedAttendanceRegister,
    archivedRule: archivedMonthlyFixedRule
  });
  if (monthlyFixedEntitlement.status !== "calculated" && verifiedAttendanceRegister.note) {
    monthlyFixedEntitlement.note = verifiedAttendanceRegister.note;
  }
  // Progressivo fisso fino all'ultima giornata effettivamente lavorata e registrata.
  // Le quote giornaliere sono utilizzabili solo se esplicitamente presenti nella fonte:
  // il motore non le deduce da turni, riposi o semplice trascorrere dei giorni.
  // Use only the contiguous, explicitly classified attendance prefix from day 1.
  // A missing/ambiguous date stops the progressive calculation; later rows cannot bridge it.
  const attendanceByDateForAccrual = new Map(verifiedAttendanceRegister.days.map(day => [String(day.date || ""), day]));
  let contiguousThroughDay = 0;
  const monthPrefix = String(competenceDate).slice(0, 7);
  const daysInAccrualMonth = new Date(Date.UTC(Number(monthPrefix.slice(0,4)), Number(monthPrefix.slice(5,7)), 0)).getUTCDate();
  for (let dayNumber = 1; dayNumber <= daysInAccrualMonth; dayNumber++) {
    const date = monthPrefix + "-" + String(dayNumber).padStart(2, "0");
    const row = attendanceByDateForAccrual.get(date);
    if (!row || row.fixedPayDayUnits === null || row.fixedPayDayUnits === undefined ||
        !Number.isFinite(Number(row.fixedPayDayUnits)) || Number(row.fixedPayDayUnits) < 0 || Number(row.fixedPayDayUnits) > 1) break;
    contiguousThroughDay = dayNumber;
  }
  const lastVerifiedWorkedDate = contiguousThroughDay
    ? verifiedAttendanceRegister.days
        .filter(day => Number(String(day.date || "").slice(8,10)) <= contiguousThroughDay &&
          (Number(day.ordinary_hours) > 0 || Number(day.overtime_hours) > 0))
        .map(day => String(day.date || ""))
        .sort()
        .at(-1) || null
    : null;
  const fixedAccrualToDate = lastVerifiedWorkedDate
    ? calculateHv17FixedAccrualToDate({
        monthlyFixedCents: salary.fixedMonthlyCents,
        competenceDate,
        asOfDate: lastVerifiedWorkedDate,
        attendance: verifiedAttendanceRegister,
        archivedRule: archivedMonthlyFixedRule
      })
    : {
        schema: "turnigpg.hv17-fixed-accrual-to-date.v1",
        status: "incomplete",
        asOfDate: null,
        monthlyFixed: money(salary.fixedMonthlyCents),
        accruedFixed: null,
        payableDayUnits: null,
        note: workedShifts.length
          ? "I turni registrati riportano " + new Set(workedShifts.map(item => item.date).filter(Boolean)).size + " giornate con almeno un turno effettivamente lavorato e " + (timeTotals.workedMinutes / 60).toLocaleString("it-IT", { maximumFractionDigits: 2 }) + " ore. Lo statino della competenza non contiene ancora le causali giornaliere necessarie per certificare la quota fissa progressiva."
          : "Non risultano turni effettivamente lavorati né giornate lavorate registrate nello statino della competenza."
      };
  const accruedAllowanceCents = lastVerifiedWorkedDate
    ? fixedAllowances.items
        .filter(item => item && item.code !== "risk_allowance_fixed_day" &&
          /^\d{4}-\d{2}-\d{2}$/.test(String(item.date || "")) && item.date <= lastVerifiedWorkedDate)
        .reduce((sum, item) => sum + (Number.isSafeInteger(item.amountCents) ? item.amountCents : 0), 0)
    : 0;
  // La quota giornaliera di rischio del piantonamento fisso diurno è utile
  // esclusivamente per la tredicesima: non va conteggiata come competenza
  // mensile ordinaria né nel progressivo variabile del mese.
  const thirteenthRiskAccrualCents = timeAccrualCutoff
    ? fixedAllowances.items
        .filter(item => item?.code === "risk_allowance_fixed_day" &&
          /^\d{4}-\d{2}-\d{2}$/.test(String(item.date || "")) && item.date <= timeAccrualCutoff)
        .reduce((sum, item) => sum + (Number.isSafeInteger(item.amountCents) ? item.amountCents : 0), 0)
    : null;
  if (ccnl === "HV17" && ["calculated", "calculated_with_pending_components"].includes(monthlySupplements.status) && monthlySupplements.thirteenth && thirteenthRiskAccrualCents !== null) {
    const accruedCents = monthlySupplements.thirteenth.accruedCents + thirteenthRiskAccrualCents;
    monthlySupplements.thirteenth = { ...monthlySupplements.thirteenth, riskAllowanceCents: thirteenthRiskAccrualCents, accruedCents, accrued: money(accruedCents) };
  }
  const accruedWorkedRestCents = lastVerifiedWorkedDate
    ? workedWeeklyRest.lines
        .filter(line => line && line.status === "calculated" &&
          /^\d{4}-\d{2}-\d{2}$/.test(String(line.workedDate || "")) &&
          line.workedDate <= lastVerifiedWorkedDate)
        .reduce((sum, line) => sum + (Number.isSafeInteger(line.amountCents) ? line.amountCents : 0), 0)
    : 0;
  const provisionalVariableCents = lastVerifiedWorkedDate
    ? accruedAllowanceCents + accruedWorkedRestCents
    : null;
  // Il lordo complessivo resta distinto: questo dato riguarda soltanto la quota fissa
  // e non include voci variabili, trattenute o netto.

  // One consolidated audit view: keep each source result distinct and never
  // turn a presence-only mismatch into a monetary/legal conclusion.
  const reconciliationChecks = [
    { id: "attendance", label: "Turni e statino", status: attendanceCheck.status },
    { id: "payslip_arithmetic", label: "Aritmetica cedolino", status: payroll.reconciliation?.status || "not_provided" },
    { id: "tax_detail", label: "Dettaglio trattenute", status: taxSummary.reconciliationStatus || "not_provided" },
    { id: "verified_expected_items", label: "Voci contrattuali verificate", status: expectedVsPaid.status },
    { id: "shift_presence", label: "Presenza maggiorazioni nei documenti", status: payrollShiftEvidence.status },
    { id: "overtime_quantity", label: "Quantità straordinario", status: payrollQuantityEvidence.status },
    { id: "worked_rest_quantity", label: "Riposi lavorati/non goduti", status: payrollRestQuantityEvidence.status },
    { id: "absence_causes", label: "Ferie, permessi e assenze", status: payrollAbsenceEvidence.status },
    { id: "leave_month_progression", label: "Progressivi ferie/permessi", status: payrollAbsenceProgression?.status || "not_compared" }
  ];
  const attentionStatuses = new Set([
    "attention", "review", "review_required", "detail_difference", "amount_difference",
    "quantity_difference", "paid_quantity_unreadable", "conflicting_shift_rest_roles",
    "shift_evidence_without_paid_line", "paid_line_without_shift_evidence",
    "missing_from_payslip", "ambiguous_paid_lines"
  ]);
  // Neutral outcomes must not downgrade the whole audit: they are neither
  // missing evidence nor a finding. Only genuinely unavailable comparisons
  // keep the overall result incomplete.
  const incompleteStatuses = new Set([
    "incomplete", "not_provided", "not_compared", "detail_incomplete", "detail_missing", "official_total_missing",
    "paid_quantity_missing", "shift_evidence_missing", "no_paid_line",
    "no_verified_expectations"
  ]);
  const reconciliationOverview = {
    schema: "turnigpg.economic-reconciliation-overview.v1",
    status: reconciliationChecks.some(item => attentionStatuses.has(item.status)) ? "attention"
      : reconciliationChecks.some(item => incompleteStatuses.has(item.status)) ? "incomplete"
      : "matched",
    checks: reconciliationChecks,
    safeguards: {
      monetaryDifferenceClaimedOnlyWithVerifiedExpectedAmount: true,
      sourceEvidenceKeptSeparate: true,
      missingDataTreatedAsZero: false,
      duplicateQuantitiesSummedAcrossSources: false
    },
    note: "Quadro riepilogativo di controllo documentale. Le differenze di presenza o quantità richiedono verifica e non costituiscono da sole prova di credito o errore retributivo."
  };

  const consultantTraining = buildConsultantTrainingStatus({
    ccnl, section, level, competenceDate,
    applicableRules: applicableKnowledgeRules,
    attendance: attendanceCheck,
    payroll,
    taxes: taxSummary,
    expectedVsPaid,
    shiftEvidence: payrollShiftEvidence,
    overtimeEvidence: payrollQuantityEvidence,
    workedRestEvidence: payrollRestQuantityEvidence,
    absenceEvidence: payrollAbsenceEvidence,
    absenceProgression: payrollAbsenceProgression
  });

  return {
    schema: "turnigpg.labour-consultant-report.v1",
    generatedFor: { ccnl, section, level: String(level).trim(), competenceDate },
    training: { manual: CONSULTANT_TRAINING, status: consultantTraining },
    referenceLibrary: {
      schema: DOCUMENT_LEARNING_ARCHIVE.knowledgeBase.schema,
      id: DOCUMENT_LEARNING_ARCHIVE.id,
      version: DOCUMENT_LEARNING_ARCHIVE.version,
      updated: DOCUMENT_LEARNING_ARCHIVE.updated,
      scope: DOCUMENT_LEARNING_ARCHIVE.scope,
      contract: DOCUMENT_LEARNING_ARCHIVE.contract,
      repositoryArchive: DOCUMENT_LEARNING_ARCHIVE.repositoryArchive,
      contractKnowledgeLookup: contractKnowledge,
      internetResearch: { enabled: true, mode: "manual_verified_source_import", noAiAgent: true, links: internetResearchLinks, instructions: "Aprire le fonti esterne solo se l’archivio locale non risolve il dubbio; verificare il testo ufficiale, la decorrenza e la sezione prima di aggiungere una nuova regola versionata." },
      knowledgeBase: DOCUMENT_LEARNING_ARCHIVE.knowledgeBase,
      authoritySeparation: DOCUMENT_LEARNING_ARCHIVE.authoritySeparation,
      sourceRegister: DOCUMENT_LEARNING_ARCHIVE.knowledgeBase.sourceRegister,
      openResearch: DOCUMENT_LEARNING_ARCHIVE.knowledgeBase.openResearch,
      applicableRules: applicableKnowledgeRules,
      legalFramework: DOCUMENT_LEARNING_ARCHIVE.knowledgeBase.legalFramework,
      payrollGuidance: DOCUMENT_LEARNING_ARCHIVE.payroll,
      shiftGuidance: DOCUMENT_LEARNING_ARCHIVE.shifts,
      consultantOperatingPolicy: {
        mode: "local_evidence_first_archive_assisted",
        priority: ["documenti individuali archiviati: cedolino, statino, turni e conferme esplicite", "regole HV17 e fonti fiscali/previdenziali già presenti nell’archivio locale versionato", "ricerca esterna soltanto se l’archivio non risolve il dubbio o una fonte risulta superata/discordante"],
        mandatoryArchiveLookupBeforeUnknown: true,
        archiveConsultationCompletedBeforeCalculations: true,
        useDocumentsFor: ["interpretare codici e voci paga", "verificare articoli, maggiorazioni, divisori e decorrenze", "riconciliare imponibili, trattenute, ratei e istituti contrattuali"],
        neverUseReferencePdfAsWorkerEvidence: true,
        neverInventMissingWorkerData: true,
        ifUnresolved: "Lasciare il calcolo non certificato, spiegare il dato mancante e indicare la fonte da approfondire; non sostituire i documenti individuali con esempi o tabelle generiche."
      }
    },
    provisional: {
      status: "incomplete",
      grossKnown: null,
      fixedMonthly: money(salary.fixedMonthlyCents),
      calculatedVariable: money(provisionalVariableCents),
      thirteenthRiskAccrual: thirteenthRiskAccrualCents === null ? null : money(thirteenthRiskAccrualCents),
      fixedEntitlement: monthlyFixedEntitlement,
      fixedAccrualToDate,
      netEstimate: null,
      excluded: ["Straordinari non ancora valorizzati", "Maggiorazioni notturne e festive non ancora valorizzate", "Trattenute fiscali e previdenziali future"],
      note: "Il lordo complessivo maturato non è ancora determinabile in modo affidabile. La paga fissa è il riferimento dell’intero mese; le indennità verificate sono mostrate separatamente. Non sommare questi valori come se fossero già maturati."
    },
    salary: {
      status: salary.status,
      fixedMonthly: money(salary.fixedMonthlyCents),
      basePay: money(salary.basePayCents),
      // HV17 art. 115: conventional daily and hourly quotients of the verified
      // contractual minimum. These are reference rates, not accrued gross pay.
      dailyBaseRate: salary.basePayCents == null || validDailyDivisor === null ? null : money(Math.round(salary.basePayCents / validDailyDivisor)),
      hourlyBaseRate: salary.basePayCents == null || validHourlyDivisor === null ? null : money(Math.round(salary.basePayCents / validHourlyDivisor)),
      dailyDivisor: validDailyDivisor,
      hourlyDivisor: validHourlyDivisor,
      canClaimContractualMinimum: salary.canClaimContractualMinimum,
      components: salary.components,
      pendingComponents: salary.pendingComponents,
      reconciliation: {
        status: salaryReconciliationItems.some(item => item.status === "amount_difference") ? "attention"
          : salaryReconciliationItems.length && salaryReconciliationItems.every(item => item.status === "matched") ? "matched"
          : "incomplete",
        items: salaryReconciliationItems,
        note: "Paga base e scatti sono confrontati con i valori mensili del riquadro retributivo, non con le competenze variabili ripartite per giorni. Gli scatti sono verificabili soltanto quando il numero è esplicitamente disponibile."
      }
    },
    time: { totals: timeTotals, days: timeAnalysis },
    premiumAllocation,
    restCycle: { days: restCycle, totals: restSummary, cycleAnalysis: gpgCycleAnalysis, rule: "Le causali esplicite dei PDF e le conferme manuali hanno precedenza. Solo la causale generica riposo può essere distinta usando il turno del giorno precedente: mattina = riposo settimanale, notte = smonto; turni misti o incompleti = non classificato. Il ciclo 6+1+1 da solo non crea causali." },
    overtime,
    workedWeeklyRest,
    fixedAllowances,
    paidPauses,
    monthlySupplements,
    attendance: attendanceCheck,
    payroll,
    monthComparison,
    taxes: taxSummary,
    inps,
    annualTax,
    payrollLineAnalysis,
    payrollShiftEvidence,
    payrollQuantityEvidence,
    payrollRestQuantityEvidence,
    payrollAbsenceEvidence,
    payrollAbsenceProgression,
    expectedVsPaid,
    reconciliationOverview,
    contractRules,
    mealVouchers,
    alerts,
    safeguards: {
      readOnly: true,
      automaticCorrection: false,
      persistencePerformed: false,
      unverifiedPremiumAmountsApplied: false,
      taxWithholdingCalculated: false,
      workedRestPremiumRequiresExplicitRecoveryAndDailyRate: true,
      percentagePremiumMinutesRequireExplicitNonOverlappingIntervals: true,
      sundayPremiumCumulationRequiresContractualVerification: true,
      sundayAllowanceRequiresDatedVerifiedRate: true,
      paidPauseRequiresDocumentedPauseOrRecovery: true,
      monthlySupplementsRequireEmploymentDatesAndVerifiedBase: true
    }
  };
}
