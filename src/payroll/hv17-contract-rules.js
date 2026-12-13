export const HV17_CONTRACT_VERSION = "2026-12-01";

export const HV17_RULES = Object.freeze({
  code: "HV17",
  effectiveFrom: "2026-12-01",
  effectiveTo: "2026-12-31",
  source: "Accordo economico HV17 del 16 febbraio 2024, tabelle conglobate con decorrenza 1 dicembre 2026; riscontro tabellare Filcams CGIL.",
  archiveSource: "Archivio nazionale dei contratti collettivi CNEL, codice HV17.",
  currency: "EUR",
  hourlyDivisor: 173,
  monthlyPayments: 14,
  sections: {
    "private-security": {
      label: "Vigilanza privata",
      levels: ["Q", "1", "2", "3", "4", "5", "6"],
      monthlyMinimums: {
        Q: 2434.74, "1": 2086.89, "2": 1946.09, "3": 1723.31,
        "4": 1528.88, "5": 1450.44, "6": 1350.44
      },
      seniorityStepAmounts: {
        Q: 31.30, "1": 26.12, "2": 23.83, "3": 22.46,
        "4": 21.13, "5": 20.52, "6": 19.66
      },
      premiums: {
        ordinaryOvertimeWeekday: { percent: 30, source: "HV17 art. straordinario" },
        overtimeWeeklyRest: { percent: 35, source: "HV17 art. straordinario" },
        overtimePublicHoliday: { percent: 40, source: "HV17 art. straordinario" },
        publicHolidayWork: { percent: 35, source: "HV17 art. lavoro festivo" },
        sundayHourlyAllowance: { amount: 0.71, unit: "EUR/hour", source: "HV17 art. lavoro domenicale" },
        weeklyRestCompensation: {
          recoveryWithinSevenDays: { percentOfDailyPay: 30 },
          recoveryAfterSevenDays: { percentOfDailyPay: 40 },
          compensatoryRestRequired: true,
          source: "HV17 art. lavoro nel giorno di riposo settimanale"
        },
        nightAttendanceAllowance: {
          roadOrTransportEscort: { amount: 5.61, unit: "EUR/attendance" },
          fixedPostOrControlRoom: { amount: 4.18, unit: "EUR/attendance" },
          source: "HV17 art. 110 — indennità relative ai servizi prestati"
        },
        riskAttendanceAllowance: {
          roadTransportEscortOrAntirapina: { amount: 3.12, unit: "EUR/attendance" },
          fixedPostOrControlRoom: { amount: 0.65, unit: "EUR/attendance" },
          source: "HV17 art. 110 — indennità relative ai servizi prestati"
        }
      },
      ordinarySchedules: {
        "5+1": { dailyMinutes: 420, annualConguaglioLeaveDays: 7 },
        "6+1+1": { dailyMinutes: 435, weeklyRestDaysPerSixWorkDays: 2 },
        administrative: { weeklyMinutes: 2400, daysPerWeek: 5, dailyMinutes: 480 }
      }
    },
    "security-services": {
      label: "Servizi di sicurezza e fiduciari",
      levels: ["A", "B", "C", "D", "E"],
      monthlyMinimums: {
        A: 2032.24, B: 1849.18, C: 1556.29, D: 1300.00, E: 1207.14
      },
      seniorityStepAmounts: { A: 21.00, B: 19.00, C: 17.00, D: 15.00, E: 0.00 },
      edrMonthly: 30.00,
      edrCondition: "Non erogato dalle imprese in regola con i versamenti al Fondo di assistenza sanitaria integrativa.",
      levelEInitialMonths: 9,
      premiums: {
        publicHolidayWork: { daytimePercent: 40, nighttimePercent: 50, source: "HV17 servizi fiduciari art. lavoro festivo" },
        sundayWork: { daytimePercent: 15, nighttimePercent: 20, effectiveFrom: "2025-01-01", source: "HV17 servizi fiduciari art. lavoro domenicale" },
        weeklyRestCompensation: {
          recoveryWithinSevenDays: { percentOfDailyPay: 10 },
          recoveryAfterSevenDays: { percentOfDailyPay: 15 },
          compensatoryRestRequired: true,
          source: "HV17 servizi fiduciari art. lavoro nel giorno di riposo settimanale"
        },
        sixthDay: { percent: 10, source: "HV17 servizi fiduciari art. indennità sesto giorno" },
        overtime: {
          weekdayDaytimeUpTo48thWeeklyHour: { percent: 25 },
          weekdayDaytimeFrom49thWeeklyHour: { percent: 30 },
          weekdayNighttime: { percent: 35 },
          holidayOrSundayDaytime: { percent: 50 },
          holidayOrSundayNighttime: { percent: 60 },
          weeklyRestSpecificRate: null,
          source: "HV17 servizi fiduciari art. lavoro straordinario"
        }
      },
      ordinarySchedules: {
        fullTime: { weeklyMinutes: 2400 }
      }
    }
  },
  calculationSafeguards: {
    doNotInferSectionFromJobTitle: true,
    doNotAutomaticallyStackOverlappingPremiums: true,
    holidaySundayStacking: "manual-review",
    weeklyRestRecoveryDateRequired: true,
    partTimeAndIndividualAgreementsRequireSeparateValidation: true
  }
});

export function getHv17Rules(section, referenceDate = HV17_CONTRACT_VERSION) {
  const date = String(referenceDate ?? "");
  if (!/^2026-\d{2}-\d{2}$/.test(date) ||
      date < HV17_RULES.effectiveFrom ||
      date > HV17_RULES.effectiveTo) {
    throw new TypeError("Snapshot economico HV17 non applicabile alla data indicata; serve una tabella con decorrenza verificata");
  }
  const rules = HV17_RULES.sections[section];
  if (!rules) throw new TypeError("Sezione HV17 non valida");
  return rules;
}

/**
 * Returns possible contractual premium components as separate candidates.
 * It deliberately does not sum overlapping components: the applicable
 * cumulation must be verified against the specific contract/individual case.
 */
export function resolveHv17PremiumCandidates({
  section,
  referenceDate = HV17_CONTRACT_VERSION,
  isPublicHoliday = false,
  isSunday = false,
  isWeeklyRest = false,
  isNight = false,
  nightAttendanceType = null,
  isRiskService = false,
  riskAttendanceType = null,
  isOvertime = false,
  weeklyHoursBeforeShift = null,
  consecutiveWorkDaysBeforeRecovery = null
}) {
  const rules = getHv17Rules(section, referenceDate);
  const candidates = [];
  const add = (code, rule, condition) => {
    candidates.push({ code, ...(rule || {}), manualReview: !rule, condition });
  };

  if (section === "private-security") {
    if (isWeeklyRest) {
      const recovery = consecutiveWorkDaysBeforeRecovery === null || consecutiveWorkDaysBeforeRecovery === undefined || consecutiveWorkDaysBeforeRecovery === "" ? Number.NaN : Number(consecutiveWorkDaysBeforeRecovery);
      const restRule = Number.isInteger(recovery) && recovery >= 7
        ? rules.premiums.weeklyRestCompensation.recoveryAfterSevenDays
        : Number.isInteger(recovery) && recovery >= 0
          ? rules.premiums.weeklyRestCompensation.recoveryWithinSevenDays
          : null;
      add("weekly_rest_compensation", restRule, "Recupero del riposo settimanale; data recupero necessaria.");
      if (isOvertime) add("overtime_weekly_rest", rules.premiums.overtimeWeeklyRest, "Straordinario svolto nel giorno di riposo.");
    } else if (isPublicHoliday) {
      add("public_holiday_work", rules.premiums.publicHolidayWork, "Lavoro in giorno festivo.");
      if (isOvertime) add("overtime_public_holiday", rules.premiums.overtimePublicHoliday, "Straordinario in giorno festivo; cumulo da verificare.");
    } else if (isOvertime) {
      add("ordinary_overtime_weekday", rules.premiums.ordinaryOvertimeWeekday, "Straordinario feriale.");
    }
    if (isNight) {
      const nightRule = nightAttendanceType === "road-or-transport-escort"
        ? rules.premiums.nightAttendanceAllowance.roadOrTransportEscort
        : nightAttendanceType === "fixed-post-or-control-room"
          ? rules.premiums.nightAttendanceAllowance.fixedPostOrControlRoom
          : null;
      add(
        "night_attendance_allowance",
        nightRule,
        nightRule
          ? "Indennità giornaliera notturna per tipologia di servizio dichiarata."
          : "Indicare se la presenza notturna riguarda zona stradale/trasporto-scorta valori oppure piantonamento fisso/sala conta/centrale operativa."
      );
    }
    if (isRiskService) {
      const riskRule = riskAttendanceType === "road-transport-escort-or-antirapina"
        ? rules.premiums.riskAttendanceAllowance.roadTransportEscortOrAntirapina
        : riskAttendanceType === "fixed-post-or-control-room"
          ? rules.premiums.riskAttendanceAllowance.fixedPostOrControlRoom
          : null;
      add(
        "risk_attendance_allowance",
        riskRule,
        riskRule
          ? "Indennità giornaliera di rischio per tipologia di servizio dichiarata."
          : "Indicare se il servizio di rischio riguarda zona stradale/trasporto-scorta valori/antirapina oppure piantonamento fisso/sala conta/centrale operativa."
      );
    }
    if (isSunday && !isPublicHoliday) add("sunday_hourly_allowance", rules.premiums.sundayHourlyAllowance, "Ore lavorate di domenica.");
  } else {
    if (isWeeklyRest) {
      const recovery = consecutiveWorkDaysBeforeRecovery === null || consecutiveWorkDaysBeforeRecovery === undefined || consecutiveWorkDaysBeforeRecovery === "" ? Number.NaN : Number(consecutiveWorkDaysBeforeRecovery);
      const restRule = Number.isInteger(recovery) && recovery >= 7
        ? rules.premiums.weeklyRestCompensation.recoveryAfterSevenDays
        : Number.isInteger(recovery) && recovery >= 0
          ? rules.premiums.weeklyRestCompensation.recoveryWithinSevenDays
          : null;
      add("weekly_rest_compensation", restRule, "Recupero del riposo settimanale; data recupero necessaria.");
      if (isOvertime) add("overtime_weekly_rest_manual_review", null, "Percentuale specifica non impostata: verificare la fattispecie contrattuale.");
    } else if (isPublicHoliday) {
      add("public_holiday_work", {
        percent: isNight ? rules.premiums.publicHolidayWork.nighttimePercent : rules.premiums.publicHolidayWork.daytimePercent
      }, "Lavoro festivo " + (isNight ? "notturno" : "diurno") + ".");
      if (isOvertime) add("overtime_holiday_manual_review", null, "Straordinario festivo: verificare l'eventuale concorso con la maggiorazione festiva.");
    } else if (isSunday) {
      add("sunday_work", {
        percent: isNight ? rules.premiums.sundayWork.nighttimePercent : rules.premiums.sundayWork.daytimePercent
      }, "Lavoro domenicale " + (isNight ? "notturno" : "diurno") + ".");
      if (isOvertime) {
        const overtime = isNight
          ? rules.premiums.overtime.holidayOrSundayNighttime
          : rules.premiums.overtime.holidayOrSundayDaytime;
        add("overtime_sunday_manual_review", overtime, "Straordinario domenicale; cumulo da verificare.");
      }
    } else if (isOvertime) {
      const weeklyHours = weeklyHoursBeforeShift === null || weeklyHoursBeforeShift === undefined || weeklyHoursBeforeShift === ""
        ? Number.NaN
        : Number(weeklyHoursBeforeShift);
      const weeklyHoursValid = Number.isFinite(weeklyHours) && weeklyHours >= 0;
      const overtime = isNight
        ? rules.premiums.overtime.weekdayNighttime
        : weeklyHoursValid
          ? weeklyHours >= 48
            ? rules.premiums.overtime.weekdayDaytimeFrom49thWeeklyHour
            : rules.premiums.overtime.weekdayDaytimeUpTo48thWeeklyHour
          : null;
      add("ordinary_overtime_weekday", overtime, "Straordinario feriale " + (isNight ? "notturno" : "diurno") + (isNight ? "." : "; monte ore settimanale precedente necessario."));
    }
  }

  return {
    section,
    candidates,
    premiumsSummed: false,
    requiresManualCumulationCheck: candidates.length > 1 || candidates.some(item => item.manualReview),
    note: "Le componenti sono separate; non sommarle automaticamente quando la giornata presenta più qualificazioni (festiva, domenicale, riposo, notturna o straordinaria)."
  };
}
