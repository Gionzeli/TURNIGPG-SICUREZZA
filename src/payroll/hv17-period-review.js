import { adaptHv17ReaderResults } from "./hv17-reader-adapter.js";
import { reconcileHv17Absences } from "./hv17-absence-reconciliation.js";
import { compareHv17ShiftsToPayroll } from "./shift-payroll-reconciliation.js";
import { normalizeHv17EmploymentProfile } from "./hv17-profile.js";
import { reviewPayrollLedgerAmounts, reviewPayrollLineArithmetic } from "./payroll-ledger.js";
import { calculateHv17FixedMonthlyPay } from "./hv17-fixed-monthly-pay.js";
import { extractSecurpolFixedPayFromPages } from "./securpol-fixed-pay-extractor.js";
import { extractG4FixedPayHeader } from "./g4-fixed-pay-extractor.js";
import { extractG4LeaveBalancesFromPages } from "./g4-leave-balance-extractor.js";
import { extractSecurpolLeaveBalancesFromPages } from "./securpol-leave-balance-extractor.js";
import { extractSecurpolAttendanceSummary, compareSecurpolAttendanceOvertime } from "./securpol-attendance-summary.js";
import { calculateMonthlyPayslipNet } from "./payslip-net-calculation.js";
import { buildMonthlyNetInputFromLedger } from "./payroll-net-ledger-bridge.js";
import { reviewHv17PremiumPayroll } from "./hv17-premium-payroll-review.js";
import { buildHv17PremiumGroupsFromShifts, mapKnownHv17PremiumCandidateRoles } from "./hv17-shift-premium-groups.js";

/**
 * Single conservative entry point for a monthly reader-to-review workflow.
 * It composes existing pure modules; it never changes the PDF readers, stores
 * data, calculates legal entitlement, or treats missing data as zero.
 */
export function reviewHv17PayrollPeriod({
  shiftResult,
  payrollResult,
  payrollPageTexts = [],
  weeklyRestDates = [],
  contractProfile = null,
  payrollPeriodEndDate = null,
  netCalculationInput = null,
  netLedgerReview = null,
  premiumReviewInput = null,
  toleranceHours = 0.02
}) {
  let adapted;
  try {
    adapted = adaptHv17ReaderResults({
      shiftResult,
      payrollResult,
      weeklyRestDates,
      patronSaintDate: contractProfile?.patronSaintDate ?? null
    });
  } catch (error) {
    return {
      status: "review-blocked-invalid-reader-data",
      contractProfile: null,
      shifts: [],
      absences: null,
      payrollLines: [],
      payrollLedger: null,
      hoursComparison: null,
      warnings: [{
        source: "dati lettori",
        reason: "Verifica interrotta: " + String(error?.message ?? error)
      }],
      readiness: {
        readerDataAdapted: false,
        shiftHoursCompared: false,
        absenceDatesCompared: false,
        allPayrollLinesClassified: false,
        contractProfileValidated: false,
        monetaryComparisonPerformed: false,
        premiumPayrollCompared: false,
        legalEntitlementCertified: false,
        readersMutated: false,
        persistentDataWritten: false
      },
      sourceVersions: null,
      note: "I dati di origine non sono stati modificati. Correggere il dato non valido e ripetere la verifica."
    };
  }

  const isSecurpol = String(payrollResult?.profile?.company ?? "").trim().toUpperCase() === "SECURPOL SPA";
  const isG4 = String(payrollResult?.profile?.company ?? "").trim().toUpperCase() === "G4 VIGILANZA";
  const hasPayrollPageTexts = Array.isArray(payrollPageTexts) && payrollPageTexts.length > 0;
  const g4LeaveBalanceExtraction = isG4 && hasPayrollPageTexts
    ? extractG4LeaveBalancesFromPages(payrollPageTexts)
    : null;
  const securpolLeaveBalanceExtraction = isSecurpol && hasPayrollPageTexts
    ? extractSecurpolLeaveBalancesFromPages(payrollPageTexts)
    : null;
  const extractedLeave = g4LeaveBalanceExtraction?.status === "extracted"
    ? g4LeaveBalanceExtraction.leave
    : securpolLeaveBalanceExtraction?.status === "extracted"
      ? securpolLeaveBalanceExtraction.leave
      : null;
  const payrollResultForAbsences = !payrollResult.leave && extractedLeave
    ? { ...payrollResult, leave: extractedLeave }
    : payrollResult;
  const absences = reconcileHv17Absences({ shiftResult, payrollResult: payrollResultForAbsences });
  const monetaryReview = reviewPayrollLedgerAmounts(adapted.payrollLedger);
  const lineArithmeticReview = reviewPayrollLineArithmetic(adapted.payrollLines);
  let premiumPayrollReview = null;
  let premiumShiftGrouping = null;
  let premiumReviewError = null;
  if (premiumReviewInput !== null && premiumReviewInput !== undefined) {
    try {
      const section = premiumReviewInput.section ?? contractProfile?.section;
      if (!section) throw new TypeError("Sezione contrattuale HV17 obbligatoria per il confronto delle maggiorazioni");
      let resolvedPremiumInput = premiumReviewInput;
      if (premiumReviewInput.autoBuildFromShifts === true) {
        premiumShiftGrouping = buildHv17PremiumGroupsFromShifts({
          shifts: adapted.shifts,
          weeklyRestDates,
          patronSaintDate: contractProfile?.patronSaintDate ?? null,
          nightWindowStart: premiumReviewInput.nightWindowStart,
          nightWindowEnd: premiumReviewInput.nightWindowEnd,
          nightAttendanceType: premiumReviewInput.nightAttendanceType ?? null,
          riskAttendanceType: premiumReviewInput.riskAttendanceType ?? null,
          riskServiceDates: premiumReviewInput.riskServiceDates ?? [],
          consecutiveWorkDaysBeforeRecoveryByDate: premiumReviewInput.consecutiveWorkDaysBeforeRecoveryByDate ?? {},
          weeklyRestRecoveryConfirmedByDate: premiumReviewInput.weeklyRestRecoveryConfirmedByDate ?? {},
          referenceDate: premiumReviewInput.referenceDate
        });
        const knownRoleMap = mapKnownHv17PremiumCandidateRoles({
          section,
          groups: premiumShiftGrouping.groups,
          payrollLines: adapted.payrollLines
        });
        resolvedPremiumInput = {
          ...premiumReviewInput,
          groups: premiumShiftGrouping.groups,
          payrollRoleByCandidateCode: { ...knownRoleMap, ...(premiumReviewInput.payrollRoleByCandidateCode ?? {}) }
        };
      }
      premiumPayrollReview = reviewHv17PremiumPayroll({
        ...resolvedPremiumInput,
        section,
        payrollLines: adapted.payrollLines,
        payrollLedger: adapted.payrollLedger
      });
    } catch (error) {
      premiumReviewError = String(error?.message ?? error);
    }
  }
  let netPayReview = null;
  let netLedgerBridge = null;
  let netCalculationError = null;
  try {
    let resolvedNetInput = netCalculationInput;
    if (netLedgerReview !== null && netLedgerReview !== undefined) {
      if (resolvedNetInput !== null && resolvedNetInput !== undefined) {
        throw new TypeError("Fornire netCalculationInput oppure netLedgerReview, non entrambi");
      }
      netLedgerBridge = buildMonthlyNetInputFromLedger(adapted.payrollLedger, netLedgerReview);
      if (netLedgerBridge.input === null) {
        netPayReview = {
          netPay: null,
          status: "review-required",
          unresolved: netLedgerBridge.unresolved,
          note: netLedgerBridge.note
        };
      } else {
        resolvedNetInput = netLedgerBridge.input;
      }
    }
    if (resolvedNetInput !== null && resolvedNetInput !== undefined && netPayReview === null) {
      netPayReview = calculateMonthlyPayslipNet(resolvedNetInput);
    }
  } catch (error) {
    netCalculationError = String(error?.message ?? error);
    netPayReview = {
      netPay: null,
      status: "invalid-explicit-net-input",
      unresolved: [netCalculationError],
      note: "Netto non calcolato: correggere gli importi e le conferme esplicite."
    };
  }
  const fixedPayExtraction = isSecurpol && hasPayrollPageTexts
    ? extractSecurpolFixedPayFromPages(payrollPageTexts)
    : null;
  const g4FixedPayExtraction = isG4 && hasPayrollPageTexts
    ? extractG4FixedPayHeader(payrollPageTexts)
    : null;
  const securpolAttendanceSummary = isSecurpol && hasPayrollPageTexts
    ? extractSecurpolAttendanceSummary(payrollPageTexts)
    : null;
  const securpolAttendanceOvertimeReview = securpolAttendanceSummary
    ? compareSecurpolAttendanceOvertime({ attendanceSummary: securpolAttendanceSummary, payrollLines: adapted.payrollLines, toleranceHours })
    : null;

  let normalizedProfile = null;
  const profileWarnings = [];
  let fixedPayReview = null;
  if (contractProfile !== null) {
    try {
      normalizedProfile = normalizeHv17EmploymentProfile(contractProfile);
      profileWarnings.push(...normalizedProfile.warnings);
      if (payrollPeriodEndDate) {
        fixedPayReview = calculateHv17FixedMonthlyPay({
          profile: {
            ...normalizedProfile,
            readerValues: contractProfile.readerValues ?? fixedPayExtraction?.readerValues ?? {}
          },
          asOfDate: payrollPeriodEndDate
        });
        if (Object.values(fixedPayReview.comparisons).some(item => item.status === "difference-review")) {
          profileWarnings.push("Una o più componenti fisse differiscono dal valore contrattuale di riferimento: richiedono verifica, non costituiscono da sole prova di errore o credito.");
        }
        if (Object.values(fixedPayReview.comparisons).some(item => item.status === "not-present")) {
          profileWarnings.push("Confronto paga fissa parziale: manca uno o più importi letti dal cedolino (paga base/scatti).");
        }
        if (fixedPayExtraction && fixedPayExtraction.status !== "extracted" && !contractProfile.readerValues) {
          profileWarnings.push(fixedPayExtraction.reason);
        }
        if (fixedPayExtraction?.status === "extracted" && contractProfile.readerValues &&
            (Number(contractProfile.readerValues.paga_base) !== fixedPayExtraction.readerValues.paga_base ||
             Number(contractProfile.readerValues.scatti) !== fixedPayExtraction.readerValues.scatti)) {
          profileWarnings.push("I valori fissi forniti e quelli estratti dal riquadro Securpol non coincidono: revisione manuale obbligatoria.");
        }
      }
    } catch (error) {
      profileWarnings.push("Profilo contrattuale non validato: " + String(error?.message ?? error));
    }
  } else {
    profileWarnings.push("Profilo contrattuale non fornito: nessuna regola economica individuale è stata applicata.");
  }

  let hoursComparison = null;
  let comparisonError = null;
  try {
    const categoriesNotSeparatelyReported = adapted.payrollLines.some(line =>
      (line.payrollRole === "ordinary-pay-days" || line.payrollRole === "ordinary-pay") && line.quantityUnit === "days"
    ) ? ["ordinary"] : [];
    hoursComparison = compareHv17ShiftsToPayroll({
      shifts: adapted.shifts,
      categoriesNotSeparatelyReported,
      payrollItems: adapted.payrollLines.map(line => ({
        code: line.code,
        label: line.label,
        category: line.hoursComparisonCategory ?? line.category,
        hours: line.hours
      })),
      toleranceHours
    });
  } catch (error) {
    comparisonError = String(error?.message ?? error);
  }

  const warnings = [
    ...adapted.warnings,
    ...absences.warnings,
    ...profileWarnings.map(reason => ({ source: "profilo contrattuale", reason }))
  ];
  if (premiumShiftGrouping?.warnings?.length) {
    warnings.push({
      source: "segmentazione maggiorazioni dai turni",
      reason: "Uno o più turni non sono stati segmentati completamente.",
      details: premiumShiftGrouping.warnings
    });
  }
  if (g4LeaveBalanceExtraction && g4LeaveBalanceExtraction.status !== "extracted") {
    warnings.push({
      source: "saldi ferie/permessi G4",
      reason: g4LeaveBalanceExtraction.reason ?? "Griglia saldi G4 non estratta: revisione manuale."
    });
  }
  if (securpolLeaveBalanceExtraction && securpolLeaveBalanceExtraction.status !== "extracted") {
    warnings.push({
      source: "saldi ferie/permessi Securpol",
      reason: securpolLeaveBalanceExtraction.reason ?? "Tabella saldi Securpol non estratta: revisione manuale."
    });
  }
  if (netCalculationError) {
    warnings.push({
      source: "calcolo aritmetico del netto",
      reason: "Calcolo non eseguito: " + netCalculationError
    });
  } else if (netPayReview?.status === "review-required") {
    warnings.push({
      source: "calcolo aritmetico del netto",
      reason: "Netto non calcolato: verificare le causali, gli importi, le categorie contabili e i duplicati.",
      details: netPayReview.unresolved ?? []
    });
  }
  if (premiumReviewError) {
    warnings.push({
      source: "maggiorazioni contrattuali / cedolino",
      reason: "Confronto non eseguito: " + premiumReviewError
    });
  } else if (premiumPayrollReview && premiumPayrollReview.status !== "premium-review-complete") {
    warnings.push({
      source: "maggiorazioni contrattuali / cedolino",
      reason: "Una o più maggiorazioni richiedono verifica o hanno importi non confrontabili.",
      details: premiumPayrollReview.unresolved
    });
  }
  if (comparisonError) {
    warnings.push({
      source: "confronto ore",
      reason: "Confronto non eseguito: " + comparisonError
    });
  }
  if (hoursComparison?.hasOverlappingShifts) {
    warnings.push({
      source: "confronto turni",
      reason: "Rilevate sovrapposizioni temporali tra turni: verificare duplicati OCR o turni simultanei prima di validare i totali.",
      count: hoursComparison.overlappingShiftPairs.length
    });
  }
  if (hoursComparison?.discrepancies.length) {
    warnings.push({
      source: "confronto ore",
      reason: "Sono presenti differenze o dati incompleti nelle categorie orarie.",
      count: hoursComparison.discrepancies.length
    });
  }
  if (securpolAttendanceOvertimeReview && securpolAttendanceOvertimeReview.status !== "match") {
    warnings.push({
      source: "statino presenze / cedolino Securpol",
      reason: securpolAttendanceOvertimeReview.reason ?? "Confronto straordinario da verificare."
    });
  }

  const allShiftRowsComplete = !adapted.warnings.some(item =>
    item.source === "lettore turni" && String(item.reason ?? "").includes("incompleto")
  );
  const profileValid = contractProfile === null || normalizedProfile !== null;
  const status = comparisonError
    ? "review-blocked-invalid-comparison-input"
    : !profileValid || !allShiftRowsComplete || adapted.unknownPayrollItems.length || hoursComparison?.hasOverlappingShifts || premiumReviewError || premiumShiftGrouping?.warnings?.length || (premiumPayrollReview && premiumPayrollReview.status !== "premium-review-complete")
      ? "review-requires-manual-review"
      : hoursComparison?.discrepancies.length || absences.discrepancies.length || premiumPayrollReview?.items?.some(item => item.status === "amount-difference-review")
        ? "review-discrepancies-found"
        : "review-quantitative-check-complete";

  return {
    status,
    contractProfile: normalizedProfile,
    fixedPayReview,
    fixedPayExtraction: fixedPayExtraction ? {
      status: fixedPayExtraction.status,
      pageNumber: fixedPayExtraction.pageNumber ?? null,
      source: fixedPayExtraction.source ?? null
    } : null,
    securpolLeaveBalanceExtraction: securpolLeaveBalanceExtraction ? {
      status: securpolLeaveBalanceExtraction.status,
      pageNumber: securpolLeaveBalanceExtraction.pageNumber ?? null,
      balances: securpolLeaveBalanceExtraction.balances ?? null,
      reason: securpolLeaveBalanceExtraction.reason ?? null
    } : null,
    g4LeaveBalanceExtraction: g4LeaveBalanceExtraction ? {
      status: g4LeaveBalanceExtraction.status,
      pageNumber: g4LeaveBalanceExtraction.pageNumber ?? null,
      mappedCount: g4LeaveBalanceExtraction.mappedCount ?? 0,
      balances: g4LeaveBalanceExtraction.balances ?? null,
      reason: g4LeaveBalanceExtraction.reason ?? null,
      unit: g4LeaveBalanceExtraction.unit ?? "reader-unit-unverified"
    } : null,
    g4FixedPayExtraction: g4FixedPayExtraction ? {
      status: g4FixedPayExtraction.status,
      pageNumber: g4FixedPayExtraction.pageNumber ?? null,
      printedValues: g4FixedPayExtraction.printedValues,
      source: g4FixedPayExtraction.source ?? null,
      reason: g4FixedPayExtraction.reason ?? null
    } : null,
    securpolAttendanceSummary: securpolAttendanceSummary ? {
      status: securpolAttendanceSummary.status,
      pageNumber: securpolAttendanceSummary.pageNumber ?? null,
      values: securpolAttendanceSummary.values ?? null,
      raw: securpolAttendanceSummary.raw ?? null,
      reason: securpolAttendanceSummary.reason ?? null
    } : null,
    securpolAttendanceOvertimeReview,
    shifts: adapted.shifts,
    absences,
    payrollLines: adapted.payrollLines,
    payrollLedger: adapted.payrollLedger,
    monetaryReview,
    lineArithmeticReview,
    premiumPayrollReview,
    premiumShiftGrouping,
    netPayReview,
    netLedgerBridge,
    hoursComparison,
    warnings,
    readiness: {
      readerDataAdapted: true,
      shiftHoursCompared: hoursComparison !== null,
      absenceDatesCompared: absences.dailyComparison.length > 0,
      leaveBalancesRead: Boolean(g4LeaveBalanceExtraction?.status === "extracted" || securpolLeaveBalanceExtraction?.status === "extracted" || payrollResult.leave),
      allPayrollLinesClassified: adapted.unknownPayrollItems.length === 0,
      contractProfileValidated: profileValid && normalizedProfile !== null,
      fixedMonthlyPayReviewed: fixedPayReview !== null,
      monetaryRowsReviewed: true,
      payrollLineArithmeticReviewed: true,
      attendanceOvertimeCompared: Boolean(securpolAttendanceOvertimeReview && ["match", "hours-mismatch"].includes(securpolAttendanceOvertimeReview.status)),
      monetaryComparisonPerformed: Boolean(premiumPayrollReview?.monetaryComparisonPerformed),
      premiumPayrollCompared: premiumPayrollReview !== null,
      premiumShiftGroupsBuilt: premiumShiftGrouping !== null,
      netPayCalculated: netPayReview?.status === "calculated-from-reviewed-explicit-amounts",
      legalEntitlementCertified: false,
      readersMutated: false,
      persistentDataWritten: false
    },
    sourceVersions: adapted.sourceVersions,
    note: "Quadro unico di verifica quantitativa e contabile preliminare. Il netto viene calcolato soltanto con importi espliciti, tutte le voci verificate e duplicati risolti; non deduce importi o aliquote e non certifica diritti o maggiorazioni. Le categorie sovrapposte (notte/domenica) non sono sommabili alle ore ordinarie."
  };
}
