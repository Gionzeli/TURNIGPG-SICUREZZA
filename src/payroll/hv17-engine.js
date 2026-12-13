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


/**
 * Splits a shift into civil-date segments and explicit day/night intervals.
 * Dates/clocks are interpreted as local wall-clock values (UTC arithmetic is
 * used only as a DST-neutral calendar ruler). Caller must supply the contract's
 * verified night window and per-date classifications; this helper does not
 * decide premiums or legal qualification. Maximum span: 24h.
 */
export function splitHv17ShiftByCivilDateAndNight({
  startDate,
  startTime,
  endDate,
  endTime,
  nightWindowStart,
  nightWindowEnd,
  dayClassificationByDate
}) {
  const validDate = value => {
    const s = String(value ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const d = new Date(s + "T00:00:00Z");
    return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : d;
  };
  const startDay = validDate(startDate);
  const endDay = validDate(endDate);
  if (!startDay || !endDay) throw new TypeError("Data turno non valida (AAAA-MM-GG)");
  const startClock = parseClockMinutes(startTime);
  const endClock = parseClockMinutes(endTime);
  const start = startDay.getTime() / 60000 + startClock;
  const end = endDay.getTime() / 60000 + endClock;
  if (end <= start || end - start > 1440) throw new TypeError("Intervallo turno non valido: durata massima 24 ore");
  const nightStart = parseClockMinutes(nightWindowStart);
  const nightEnd = parseClockMinutes(nightWindowEnd);
  if (nightStart === nightEnd) throw new TypeError("Fascia notturna non valida");
  if (!dayClassificationByDate || typeof dayClassificationByDate !== "object" || Array.isArray(dayClassificationByDate)) {
    throw new TypeError("Classificazione calendario per data obbligatoria");
  }

  const isNightMinute = minuteOfDay => nightStart < nightEnd
    ? minuteOfDay >= nightStart && minuteOfDay < nightEnd
    : minuteOfDay >= nightStart || minuteOfDay < nightEnd;
  const boundaries = new Set([start, end]);
  const firstDay = Math.floor(start / 1440);
  const lastDay = Math.floor((end - 1) / 1440);
  for (let day = firstDay; day <= lastDay; day++) {
    const base = day * 1440;
    boundaries.add(base);
    boundaries.add(base + 1440);
    for (const edge of [nightStart, nightEnd]) {
      let point = base + edge;
      if (edge === 0) point = base;
      if (point > start && point < end) boundaries.add(point);
    }
  }
  const sorted = [...boundaries].filter(x => x >= start && x <= end).sort((a,b)=>a-b);
  const segments = [];
  for (let i=0;i<sorted.length-1;i++) {
    const a=sorted[i], b=sorted[i+1];
    if (b<=a) continue;
    const dayIndex=Math.floor(a/1440);
    const date=new Date(dayIndex*1440*60000).toISOString().slice(0,10);
    const classification=dayClassificationByDate[date];
    if (!classification || typeof classification !== "object") {
      throw new TypeError("Classificazione calendario mancante per " + date);
    }
    const minuteOfDay=((Math.floor(a)%1440)+1440)%1440;
    segments.push({
      date,
      startMinute: minuteOfDay,
      endMinute: ((Math.floor(b)%1440)+1440)%1440,
      durationMinutes: Math.round(b-a),
      isNight: isNightMinute(minuteOfDay),
      classification: { ...classification }
    });
  }
  return {
    segments,
    totalMinutes: Math.round(end-start),
    premiumsPriced: false,
    note: "Segmentazione temporale; fascia notturna e classificazioni sono input espliciti da verificare sul CCNL/calendario. Nessuna maggiorazione o cumulo viene dedotto."
  };
}


/**
 * Summarizes independently classified time bands for premium review.
 * Candidate buckets intentionally overlap: their minutes must never be added
 * together to derive payable hours or cumulative premiums. Classification
 * flags must come from a verified calendar/contract source.
 */
export function summarizeHv17PremiumCandidates(segments) {
  if (!Array.isArray(segments)) throw new TypeError("segments deve essere un array");
  const totals = {
    totalMinutes: 0,
    nightMinutes: 0,
    sundayMinutes: 0,
    publicHolidayMinutes: 0,
    weeklyRestMinutes: 0,
    nightAndSundayMinutes: 0,
    nightAndHolidayMinutes: 0,
    nightAndWeeklyRestMinutes: 0,
    sundayAndHolidayMinutes: 0,
    sundayAndWeeklyRestMinutes: 0,
    holidayAndWeeklyRestMinutes: 0,
    multipleClassificationMinutes: 0
  };
  for (const [index, segment] of segments.entries()) {
    const minutes = Number(segment?.durationMinutes);
    if (!Number.isInteger(minutes) || minutes < 0) {
      throw new TypeError("Durata segmento non valida all'indice " + index);
    }
    const flags = {
      night: segment?.isNight,
      sunday: segment?.classification?.isSunday,
      holiday: segment?.classification?.isPublicHoliday,
      weeklyRest: segment?.classification?.isWeeklyRest
    };
    for (const [key, value] of Object.entries(flags)) {
      if (typeof value !== "boolean") {
        throw new TypeError("Classificazione " + key + " obbligatoria e booleana all'indice " + index);
      }
    }
    const active = Object.entries(flags).filter(([, value]) => value).map(([key]) => key);
    totals.totalMinutes += minutes;
    if (flags.night) totals.nightMinutes += minutes;
    if (flags.sunday) totals.sundayMinutes += minutes;
    if (flags.holiday) totals.publicHolidayMinutes += minutes;
    if (flags.weeklyRest) totals.weeklyRestMinutes += minutes;
    if (flags.night && flags.sunday) totals.nightAndSundayMinutes += minutes;
    if (flags.night && flags.holiday) totals.nightAndHolidayMinutes += minutes;
    if (flags.night && flags.weeklyRest) totals.nightAndWeeklyRestMinutes += minutes;
    if (flags.sunday && flags.holiday) totals.sundayAndHolidayMinutes += minutes;
    if (flags.sunday && flags.weeklyRest) totals.sundayAndWeeklyRestMinutes += minutes;
    if (flags.holiday && flags.weeklyRest) totals.holidayAndWeeklyRestMinutes += minutes;
    if (active.length > 1) totals.multipleClassificationMinutes += minutes;
  }
  return {
    ...totals,
    overlapBucketsAreNonAdditive: true,
    premiumsPriced: false,
    legalCumulationDetermined: false,
    status: totals.multipleClassificationMinutes > 0 ? "requires-cumulation-review" : "classification-only",
    note: "Le fasce sono conteggiate separatamente e possono sovrapporsi. I minuti non vanno sommati tra categorie; il cumulo economico richiede la regola contrattuale applicabile e confermata."
  };
}
