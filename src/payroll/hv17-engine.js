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
  const match = /^(?:([01]\\d|2[0-3])):([0-5]\\d)$/.exec(String(value ?? ""));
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
