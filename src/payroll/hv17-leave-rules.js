const VALID_SECTIONS = new Set(["private-security", "security-services"]);
const VALID_SCHEDULES = new Set(["5+1", "6+1+1", "administrative", "weekly40", "five-day", "six-day"]);

function nonNegative(value, label) {
  const number = Number(value ?? 0);
  if (!Number.isFinite(number) || number < 0) throw new TypeError(label + " deve essere non negativo");
  return number;
}

/**
 * Contractual annual leave/permit entitlements, expressed in working days.
 * Part-time and individual/company agreements require a separate adjustment.
 * The function never guesses a section from the job title.
 */
export function getHv17LeaveEntitlements({ section, scheduleType, workdaysPerWeek = null }) {
  if (!VALID_SECTIONS.has(section)) throw new TypeError("Sezione HV17 non valida");
  if (!VALID_SCHEDULES.has(scheduleType)) throw new TypeError("Schema orario non valido");

  if (section === "private-security") {
    const bySchedule = {
      "5+1": {
        vacationDays: 25,
        rolDays: 7,
        exHolidayDays: 6,
        fourthNovemberDays: 1,
        notes: ["Il permesso di conguaglio/ROL del sistema 5+1 è rappresentato una sola volta: non sommare due voci da 7 giorni."]
      },
      "6+1+1": {
        vacationDays: 23,
        rolDays: 0,
        exHolidayDays: 0,
        fourthNovemberDays: 0,
        absorbed: ["ROL/conguaglio", "ex festività", "permesso 4 novembre"],
        notes: ["Nel sistema 6+1+1 questi permessi risultano assorbiti dallo schema orario."]
      },
      administrative: {
        vacationDays: 22,
        rolDays: 3,
        exHolidayDays: 6,
        fourthNovemberDays: 1,
        notes: ["Schema amministrativo 5+2, giornata ordinaria di 8 ore."]
      }
    };
    if (scheduleType === "weekly40") {
      return {
        section, scheduleType, vacationDays: null, rolDays: 6,
        exHolidayDays: 6, fourthNovemberDays: 1,
        requiresManualConfiguration: true,
        notes: ["Per il personale tecnico-operativo a 40 ore: 6 giorni ROL e 6 giorni ex festività/Santo Patrono; conversione in ore e 4 novembre da verificare sulla distribuzione individuale."]
      };
    }
    const entitlement = bySchedule[scheduleType];
    if (!entitlement) {
      return {
        section, scheduleType, vacationDays: null, rolDays: null,
        exHolidayDays: null, fourthNovemberDays: null,
        requiresManualConfiguration: true,
        notes: ["Distribuzione individuale da verificare."]
      };
    }
    return {
      section, scheduleType, ...entitlement,
      unit: "working-days/year",
      partTimeAdjustmentRequired: true,
      sourceVersion: "HV17-2026-12-13"
    };
  }

  if (scheduleType === "weekly40") {
    if (workdaysPerWeek !== 5 && workdaysPerWeek !== 6) {
      return {
        section, scheduleType, vacationDays: null, rolDays: 0,
        exHolidayDays: 5, requiresManualConfiguration: true,
        notes: ["Per i Servizi di sicurezza indicare se l'orario è distribuito su 5 o 6 giorni."]
      };
    }
    return {
      section, scheduleType, workdaysPerWeek,
      vacationDays: workdaysPerWeek === 5 ? 22 : 26,
      rolDays: 0,
      exHolidayDays: 5,
      unit: "working-days/year",
      partTimeAdjustmentRequired: true,
      sourceVersion: "HV17-2026-12-13",
      notes: ["Le 5 ex festività sono convertite in permessi annuali."]
    };
  }
  throw new TypeError("Schema orario non coerente con la sezione HV17");
}

/** Balance from payroll opening balance plus explicit accruals minus use. */
export function calculateLeaveBalance({ opening = 0, accrued = 0, used = 0 }) {
  const openingValue = nonNegative(opening, "Saldo iniziale");
  const accruedValue = nonNegative(accrued, "Maturato");
  const usedValue = nonNegative(used, "Goduto");
  const balance = Math.round((openingValue + accruedValue - usedValue) * 100) / 100;
  return {
    opening: openingValue,
    accrued: accruedValue,
    used: usedValue,
    balance,
    negativeBalance: balance < 0,
    unit: "same-as-input"
  };
}

/**
 * Contractual sick-pay summary. This is a rule reference, not a net-pay
 * calculation: the payroll base and INPS daily benefit must be supplied
 * by a separate verified payroll calculation.
 */
export function getHv17SicknessTreatment({ dayNumber, episodeType }) {
  const day = Number(dayNumber);
  if (!Number.isInteger(day) || day < 1) throw new TypeError("Giorno di malattia non valido");
  if (!["single-episode", "multiple-episodes"].includes(episodeType)) {
    throw new TypeError("Tipologia episodio di malattia non valida");
  }
  const comportoDays = episodeType === "single-episode" ? 300 : 240;
  let employerIntegrationTargetPercent = null;
  let treatment = "manual-review";
  if (day <= 3) {
    employerIntegrationTargetPercent = 100;
    treatment = "contractual-waiting-period";
  } else if (day <= 180) {
    employerIntegrationTargetPercent = 100;
    treatment = "integration-to-100-percent";
  }
  return {
    dayNumber: day,
    episodeType,
    comportoLimitCalendarYearDays: comportoDays,
    withinComporto: day <= comportoDays,
    employerIntegrationTargetPercent,
    treatment,
    requiresInpsDailyBenefitCalculation: day >= 4,
    note: day > 180
      ? "Oltre il 180° giorno il trattamento economico non è determinato da questo riepilogo: verifica normativa, evento e contratto individuale."
      : "Il 100% è un obiettivo di trattamento contrattuale; il calcolo monetario richiede imponibile giornaliero e quota INPS verificati."
  };
}
