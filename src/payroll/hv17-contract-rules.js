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
        ordinaryOvertimeWeekday: {
          percent: 30,
          source: "HV17 art. 79, personale del ruolo tecnico-operativo: straordinario feriale.",
          applicabilityVerified: true
        },
        overtimeWeeklyRest: {
          percent: 35,
          source: "HV17 art. 79: straordinario nel giorno di riposo settimanale con diritto al recupero.",
          applicabilityVerified: true
        },
        overtimePublicHoliday: {
          percent: 40,
          source: "HV17 art. 79: straordinario nei giorni di festività nazionali e infrasettimanali.",
          applicabilityVerified: true
        },
        publicHolidayWork: {
          reportedReference: { percent: 35 },
          source: "Scheda FISASCAT CISL HV17, sezione Lavoro festivo: maggiorazione 35%; la stessa scheda distingue il personale tecnico-operativo e il lavoro su turni. Applicabilità automatica alle ore di turno ordinario da verificare sul testo coordinato e sulla fattispecie concreta.",
          applicabilityVerified: false,
          reviewStatus: "manual-review-until-ordinary-shift-scope-confirmed"
        },
        sundayHourlyAllowance: {
          amount: 0.71,
          unit: "EUR/hour",
          source: "HV17, lavoro domenicale: €0,71 per ogni ora effettivamente lavorata dalle 00:00 alle 24:00 della domenica, confermato nella scheda FISASCAT CISL aggiornata al periodo 01/06/2023–31/12/2026.",
          applicabilityVerified: true
        },
        weeklyRestCompensation: {
          recoveryWithinSevenDays: { percentOfDailyPay: 30 },
          recoveryAfterSevenDays: { percentOfDailyPay: 40 },
          compensatoryRestRequired: true,
          source: "HV17 art. 73: lavoro nel giorno di riposo settimanale; 30% se recupero entro il settimo giorno, 40% dopo sette giorni consecutivi di lavoro.",
          applicabilityVerified: true
        },
        nightAttendanceAllowance: {
          roadOrTransportEscort: { amount: 5.61, unit: "EUR/attendance" },
          fixedPostOrControlRoom: { amount: 4.18, unit: "EUR/attendance" },
          source: "HV17, indennità per lavoro notturno: valori riportati nella scheda FISASCAT CISL aggiornata al periodo contrattuale 01/06/2023–31/12/2026.",
          applicabilityVerified: true,
          conditions: "Importo giornaliero per giornata di presenza in servizio notturno; zona stradale/trasporto-scorta valori oppure piantonamento fisso/sala conta/centrale operativa."
        },
        riskAttendanceAllowance: {
          roadTransportEscortOrAntirapina: { amount: 3.12, unit: "EUR/attendance" },
          fixedPostOrControlRoom: { amount: 0.65, unit: "EUR/attendance" },
          source: "HV17, indennità di rischio: valori e ambiti riportati nella scheda FISASCAT CISL aggiornata al periodo contrattuale 01/06/2023–31/12/2026.",
          applicabilityVerified: true,
          conditions: "Importo giornaliero per presenza in servizio diurna nelle tipologie indicate; non cumulabile con l'indennità per lavoro notturno; computabile soltanto ai fini della tredicesima.",
          thirteenthOnly: true,
          excludedFromHourlyRate: true
        }
      },
      ordinarySchedules: {
        "5+1": { dailyMinutes: 420, annualConguaglioLeaveDays: 7 },
        "6+1+1": { dailyMinutes: 435, weeklyRestDaysPerSixWorkDays: 2 },
        administrative: { weeklyMinutes: 2400, daysPerWeek: 5, dailyMinutes: 480 }
      },
      leaveEntitlements: {
        effectiveFrom: "2023-06-01",
        effectiveTo: "2026-12-31",
        vacationDaysPerYear: { "5+1": 25, "6+1+1": 23, "5+2": 22 },
        paidLeaveDaysPerYear: {
          technicalOperational: {
            "5+1": { exFestivitiesAndPatron: 6, scheduleConguaglio: 7, fourthNovember: 1, total: 14 },
            "6+1+1": { absorbedBySchedule: true, separateDays: 0 }
          },
          administrative: { exFestivitiesAndPatron: 6, annualRols: 3, fourthNovember: 1, total: 10 }
        },
        source: "FISASCAT CISL, CCNL Vigilanza Privata (Armata), sezioni Orario, Ferie, Permessi ed ex festività; art. 94 HV17 per permessi annuali.",
        sourceUrl: "https://fisascatcislromaelazio.it/contratti/vigilanza-privata",
        applicabilityVerified: true,
        notes: "La distribuzione dipende dal regime 5+1, 6+1+1 o 5+2. Nel 6+1+1 permessi di conguaglio/ROL ed ex festività sono assorbiti dallo schema di orario."
      },
      sickness: {
        effectiveFrom: "2023-06-01",
        effectiveTo: "2026-12-31",
        comportoDays: { multipleEpisodesCalendarYear: 240, singleEpisodeCalendarYear: 300 },
        treatment: { firstThreeDaysPercent: 100, integrationFromDay: 4, integrationThroughDay: 180, integrationPercent: 100 },
        source: "FISASCAT CISL, CCNL Vigilanza Privata (Armata), sezione Malattia.",
        sourceUrl: "https://fisascatcislromaelazio.it/contratti/vigilanza-privata",
        applicabilityVerified: true,
        notes: "Il conteggio del comporto e l'integrazione economica richiedono la classificazione degli eventi come distinti o continuazione e i dati di calendario; non applicare come semplice somma di giorni OCR."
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
        publicHolidayWork: { daytimePercent: 40, nighttimePercent: 50, source: "Scheda FISASCAT CISL HV17 Servizi Fiduciari: lavoro festivo 40% diurno e 50% notturno; validità 01/06/2023–31/12/2026.", sourceUrl: "https://fisascatcislromaelazio.it/contratti/servizi-fiduciari", applicabilityVerified: true },
        sundayWork: { daytimePercent: 15, nighttimePercent: 20, effectiveFrom: "2025-01-01", effectiveTo: "2026-12-31", source: "Scheda FISASCAT CISL HV17 Servizi Fiduciari: lavoro domenicale 15% diurno e 20% notturno dal 01/01/2025.", sourceUrl: "https://fisascatcislromaelazio.it/contratti/servizi-fiduciari", applicabilityVerified: true },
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
          source: "Scheda FISASCAT CISL HV17 Servizi Fiduciari: straordinario feriale diurno 25% fino alla 48ª ora e 30% dalla 49ª; notturno 35%; festivo/domenicale diurno 50% e notturno 60%.", sourceUrl: "https://fisascatcislromaelazio.it/contratti/servizi-fiduciari", applicabilityVerified: true
        }
      },
      ordinarySchedules: {
        fullTime: { weeklyMinutes: 2400 }
      },
      leaveEntitlements: {
        effectiveFrom: "2023-06-01",
        effectiveTo: "2026-12-31",
        vacationDaysPerYear: { "5-day-week": 22, "6-day-week": 26 },
        paidLeaveDaysPerYear: { exFestivities: 5 },
        source: "FISASCAT CISL, CCNL Servizi Fiduciari HV17, sezioni Ferie e Permessi ex festività.",
        sourceUrl: "https://fisascatcislromaelazio.it/contratti/servizi-fiduciari",
        applicabilityVerified: true,
        notes: "La base giorni dipende dalla settimana di 5 o 6 giorni; part-time e orari ridotti richiedono il riproporzionamento previsto dal contratto."
      },
      sickness: {
        effectiveFrom: "2023-06-01",
        effectiveTo: "2026-12-31",
        comportoDays: { multipleEpisodesCalendarYear: 240, singleEpisodeCalendarYear: 300 },
        treatment: { firstThreeDaysPercent: 100, integrationFromDay: 4, integrationThroughDay: 180, integrationPercent: 100 },
        source: "FISASCAT CISL, CCNL Servizi Fiduciari HV17, sezione Malattia.",
        sourceUrl: "https://fisascatcislromaelazio.it/contratti/servizi-fiduciari",
        applicabilityVerified: true,
        notes: "Il conteggio del comporto e l'integrazione economica richiedono la classificazione degli eventi come distinti o continuazione e i dati di calendario; non applicare come semplice somma di giorni OCR."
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
  weeklyRestRecoveryConfirmed = false,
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
      if (isOvertime) add(
        "overtime_weekly_rest",
        weeklyRestRecoveryConfirmed === true ? rules.premiums.overtimeWeeklyRest : null,
        "Straordinario nel giorno di riposo settimanale: il 35% dell'art. 79 richiede il diritto al recupero compensativo esplicitamente confermato."
      );
    } else if (isPublicHoliday) {
      add("public_holiday_work", null, "La scheda FISASCAT riporta il 35% per lavoro festivo, ma la classificazione del turno tecnico-operativo ordinario va verificata prima di applicarlo automaticamente.");
      if (isOvertime) add("overtime_public_holiday", rules.premiums.overtimePublicHoliday, "Straordinario in giorno di festività nazionale o infrasettimanale; cumulo da verificare.");
    } else if (isOvertime) {
      add("ordinary_overtime_weekday", rules.premiums.ordinaryOvertimeWeekday, "Straordinario feriale del personale tecnico-operativo.");
    }
    if (isNight) {
      const nightTypeKnown = nightAttendanceType === "road-or-transport-escort" ||
        nightAttendanceType === "fixed-post-or-control-room";
      const nightRule = nightTypeKnown
        ? (nightAttendanceType === "road-or-transport-escort"
          ? rules.premiums.nightAttendanceAllowance.roadOrTransportEscort
          : rules.premiums.nightAttendanceAllowance.fixedPostOrControlRoom)
        : null;
      add(
        "night_attendance_allowance",
        nightRule,
        nightTypeKnown
          ? "Indennità giornaliera per presenza in servizio notturno; verificare la giornata e la tipologia di servizio."
          : "Indicare la tipologia di servizio notturno: zona stradale/trasporto-scorta valori oppure piantonamento fisso/sala conta/centrale operativa."
      );
    }
    if (isRiskService) {
      const riskTypeKnown = riskAttendanceType === "road-transport-escort-or-antirapina" ||
        riskAttendanceType === "fixed-post-or-control-room";
      const riskRule = riskTypeKnown && !isNight
        ? (riskAttendanceType === "road-transport-escort-or-antirapina"
          ? rules.premiums.riskAttendanceAllowance.roadTransportEscortOrAntirapina
          : rules.premiums.riskAttendanceAllowance.fixedPostOrControlRoom)
        : null;
      add(
        "risk_attendance_allowance",
        riskRule,
        isNight
          ? "Indennità di rischio non cumulabile con l'indennità notturna: non applicata automaticamente nella stessa giornata."
          : riskTypeKnown
            ? "Indennità giornaliera per servizio diurno nella tipologia indicata; computabile soltanto ai fini della tredicesima."
            : "Indicare la tipologia di servizio diurno e verificare la presenza effettiva."
      );
    }
    if (isSunday && !isPublicHoliday) add("sunday_hourly_allowance", rules.premiums.sundayHourlyAllowance, "€0,71 per ogni ora effettivamente lavorata la domenica; non moltiplicare per ore non lavorate e verificare eventuali accordi aziendali/territoriali.");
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
      if (isOvertime) add("overtime_holiday", isNight ? rules.premiums.overtime.holidayOrSundayNighttime : rules.premiums.overtime.holidayOrSundayDaytime, "Straordinario festivo " + (isNight ? "notturno" : "diurno") + "; non sommare automaticamente la maggiorazione festiva ordinaria.");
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
