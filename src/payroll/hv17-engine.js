const VALID_DAY_KINDS = new Set(["ordinary", "rest", "holiday", "leave", "sickness"]);

function asNonNegativeMinutes(value, label) {
  const number = Number(value ?? 0);
  if (!Number.isInteger(number) || number < 0) {
    throw new TypeError(label + " deve essere un numero intero di minuti non negativo");
  }
  return number;
}

function formatHours(minutes) {
  return Math.round((minutes / 60) * 100) / 100;
}

export function parseClockMinutes(value) {
  const match = /^(?:([01]\d|2[0-3])):([0-5]\d)$/.exec(String(value ?? ""));
  if (!match) throw new TypeError("Orario non valido: " + value);
  return Number(match[1]) * 60 + Number(match[2]);
}

export function getShiftDurationMinutes(startTime, endTime) {
  const start = parseClockMinutes(startTime);
  const end = parseClockMinutes(endTime);
  return end > start ? end - start : end + 1440 - start;
}

export function normalizeHv17Section(value) {
  if (value === "private-security") return value;
  if (value === "security-services") return value;
  throw new TypeError("Sezione HV17 non valida: scegliere Vigilanza privata o Servizi di sicurezza");
}


/**
 * Suggests a possible HV17 section from an explicitly described activity and
 * the declared need for a GPG decree. This is a screening aid only: the signed
 * individual contract and actual duties remain decisive for final review.
 */
export function suggestHv17SectionForActivity({
  activity,
  requiresGpgDecree,
  specialSecurityNeeds
}) {
  const normalizedActivity = String(activity ?? "").trim().toLowerCase();
  const supportedActivities = new Set([
    "portierato",
    "reception",
    "access-control",
    "non-armed-security",
    "gpg-vigilance",
    "private-vigilance"
  ]);
  if (!supportedActivities.has(normalizedActivity)) {
    return {
      suggestedSection: null,
      status: "manual-review",
      reason: "Attività non riconosciuta: verificare declaratoria e contratto individuale."
    };
  }
  if (typeof requiresGpgDecree !== "boolean" ||
      typeof specialSecurityNeeds !== "boolean") {
    return {
      suggestedSection: null,
      status: "manual-review",
      reason: "Dichiarare se il servizio richiede decreto GPG e se presenta speciali esigenze di sicurezza."
    };
  }
  if (requiresGpgDecree) {
    return {
      suggestedSection: "private-security",
      status: "candidate-requires-contract-confirmation",
      reason: "Il servizio è dichiarato come soggetto a decreto GPG; confermare sezione e livello sul contratto individuale."
    };
  }
  if (specialSecurityNeeds) {
    return {
      suggestedSection: null,
      status: "manual-review",
      reason: "Speciali esigenze di sicurezza dichiarate ma decreto GPG non richiesto: verificare la fattispecie e l'inquadramento prima di classificare."
    };
  }
  if (normalizedActivity === "gpg-vigilance" ||
      normalizedActivity === "private-vigilance") {
    return {
      suggestedSection: null,
      status: "manual-review",
      reason: "Mansione di vigilanza privata dichiarata senza decreto GPG: verificare la corretta qualificazione del servizio."
    };
  }
  return {
    suggestedSection: "security-services",
    status: "candidate-requires-contract-confirmation",
    reason: "Portierato/reception/controllo accessi senza decreto GPG e senza speciali esigenze: possibile sezione Servizi di sicurezza; confermare sempre contratto individuale e attività effettive."
  };
}

export function getHv17Classification({ section, role }) {
  const normalizedSection = normalizeHv17Section(section);
  const normalizedRole = String(role ?? "").trim().toLowerCase();
  if (!normalizedRole) throw new TypeError("Mansione obbligatoria");
  if (normalizedSection === "private-security") {
    return {
      section: normalizedSection,
      role: "gpg-or-vigilance",
      note: "Verificare il decreto GPG, il profilo e il livello riportati nel contratto individuale."
    };
  }
  return {
    section: normalizedSection,
    role: "security-services",
    note: "Portierato e servizi non armati vanno confermati dal contratto individuale e dall'inquadramento aziendale; la sola mansione non determina automaticamente il livello."
  };
}

/**
 * Reconciles ordinary-day hour deficits against ordinary-day surplus only.
 * Work on weekly rest and public holidays is deliberately kept outside this
 * balance and returned in separate buckets. It does not assign legal premiums.
 */
export function reconcileHv17PeriodHours({
  days,
  dailyOrdinaryMinutes = 435
}) {
  const target = asNonNegativeMinutes(dailyOrdinaryMinutes, "dailyOrdinaryMinutes");
  if (!Array.isArray(days)) throw new TypeError("days deve essere un array");

  let ordinaryWorked = 0;
  let ordinaryCredited = 0;
  let ordinaryDeficit = 0;
  let ordinarySurplus = 0;
  let restWorked = 0;
  let holidayWorked = 0;
  let leaveCredited = 0;
  let sicknessCredited = 0;
  const details = [];

  for (const day of days) {
    const kind = String(day?.kind ?? "ordinary");
    if (!VALID_DAY_KINDS.has(kind)) throw new TypeError("Tipo giornata non valido: " + kind);
    const worked = asNonNegativeMinutes(day?.workedMinutes, "workedMinutes");
    const credited = asNonNegativeMinutes(day?.creditedMinutes, "creditedMinutes");
    const date = String(day?.date ?? "");

    if (kind === "rest") {
      restWorked += worked;
      details.push({ date, kind, workedMinutes: worked, excludedFromOrdinaryBalance: true });
      continue;
    }
    if (kind === "holiday") {
      holidayWorked += worked;
      details.push({ date, kind, workedMinutes: worked, excludedFromOrdinaryBalance: true });
      continue;
    }
    if (kind === "leave") {
      leaveCredited += credited;
    }
    if (kind === "sickness") {
      sicknessCredited += credited;
    }

    ordinaryWorked += worked;
    ordinaryCredited += credited;
    const delta = worked + credited - target;
    if (delta < 0) ordinaryDeficit += -delta;
    if (delta > 0) ordinarySurplus += delta;
    details.push({
      date,
      kind,
      workedMinutes: worked,
      creditedMinutes: credited,
      deltaMinutes: delta,
      excludedFromOrdinaryBalance: false
    });
  }

  const offsetMinutes = Math.min(ordinaryDeficit, ordinarySurplus);
  const netOvertimeMinutes = ordinarySurplus - offsetMinutes;
  const residualDeficitMinutes = ordinaryDeficit - offsetMinutes;

  return {
    dailyOrdinaryMinutes: target,
    ordinaryWorkedMinutes: ordinaryWorked,
    ordinaryCreditedMinutes: ordinaryCredited,
    ordinaryDeficitMinutes: ordinaryDeficit,
    ordinarySurplusMinutes: ordinarySurplus,
    deficitOffsetMinutes: offsetMinutes,
    netOrdinaryOvertimeMinutes: netOvertimeMinutes,
    residualDeficitMinutes,
    restWorkedMinutes: restWorked,
    holidayWorkedMinutes: holidayWorked,
    leaveCreditedMinutes: leaveCredited,
    sicknessCreditedMinutes: sicknessCredited,
    details,
    monetaryPremiumsApplied: false,
    note: "Il saldo ore non determina da solo il trattamento retributivo: maggiorazioni, banca ore, riposi e festività richiedono la specifica regola HV17 applicabile e l'accordo individuale/aziendale."
  };
}

export function calculateHv17HourlyBase(monthlyContractualBase, hourlyDivisor = 173) {
  const base = Number(monthlyContractualBase);
  const divisor = Number(hourlyDivisor);
  if (!Number.isFinite(base) || base < 0) throw new TypeError("Retribuzione mensile non valida");
  if (!Number.isFinite(divisor) || divisor <= 0) throw new TypeError("Divisore orario non valido");
  return Math.round((base / divisor) * 100) / 100;
}


/**
 * Splits explicitly identified weekday daytime overtime across the HV17
 * 48-hour boundary for Vigilanza privata. This is a quantity splitter only:
 * callers must first establish that the hours are legally/contractually
 * overtime and that no night, Sunday, holiday or weekly-rest rule applies.
 */
export function splitHv17SecurityWeekdayOvertimeBands({
  weeklyHoursBeforeShift,
  overtimeHours
}) {
  const before = Number(weeklyHoursBeforeShift);
  const hours = Number(overtimeHours);
  if (!Number.isFinite(before) || before < 0) {
    throw new TypeError("Ore settimanali precedenti non valide");
  }
  if (!Number.isFinite(hours) || hours < 0) {
    throw new TypeError("Ore straordinarie non valide");
  }
  const to48th = Math.min(hours, Math.max(0, 48 - before));
  const from49th = Math.max(0, hours - to48th);
  return {
    section: "private-security",
    classification: "weekday-daytime-overtime-only",
    hoursUpTo48th: Math.round(to48th * 10000) / 10000,
    hoursFrom49th: Math.round(from49th * 10000) / 10000,
    totalOvertimeHours: Math.round(hours * 10000) / 10000,
    rates: { upTo48thPercent: 25, from49thPercent: 30 },
    premiumsPriced: false,
    requiresApplicabilityConfirmation: true,
    note: "Ripartizione quantitativa, non determina da sola il diritto allo straordinario né il cumulo con altre maggiorazioni."
  };
}
