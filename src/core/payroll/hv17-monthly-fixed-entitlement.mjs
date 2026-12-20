/**
 * HV17 art. 113 monthly fixed-pay reconstruction.
 * Only a verified complete daily register for the whole competence month
 * can authorize this calculation. Missing dates are never treated as unpaid.
 */
function numeric(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !value.trim()) return null;
  const raw = value.trim().replace(/\s/g, "");
  const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
function monthDays(date) {
  if (typeof date !== "string" || date.length !== 10 || date[4] !== "-" || date[7] !== "-") return null;
  const year = Number(date.slice(0, 4)), month = Number(date.slice(5, 7));
  if (month < 1 || month > 12) return null;
  const parsed = new Date(date + "T00:00:00.000Z");
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) return null;
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}
export function calculateHv17MonthlyFixedEntitlement({ monthlyFixedCents = null, competenceDate, attendance = null, archivedRule = null } = {}) {
  const count = monthDays(competenceDate);
  const month = String(competenceDate || "").slice(0, 7);
  const incomplete = note => ({
    schema: "turnigpg.hv17-monthly-fixed-entitlement.v1",
    status: "incomplete",
    monthlyFixed: Number.isSafeInteger(monthlyFixedCents) ? Number((monthlyFixedCents / 100).toFixed(2)) : null,
    unpaidDeduction: null, fixedEntitlement: null, unpaidDayUnits: null, unpaidHours: null, note
  });
  if (!count) return incomplete("Competenza non valida.");
  if (!Number.isSafeInteger(monthlyFixedCents) || monthlyFixedCents <= 0) return incomplete("Manca una retribuzione fissa mensile verificata.");
  if (archivedRule?.id !== "HV17-ART113-RETRIBUZIONE-MENSILE") {
    return incomplete("La regola HV17 art. 113 non è stata caricata dall'archivio applicabile: non calcolo quote fisse.");
  }
  if (attendance?.coverageComplete !== true || attendance?.coveragePeriod !== month || !Array.isArray(attendance?.days)) {
    return incomplete("Serve uno statino presenze completo e verificato per tutto il mese. I soli turni registrati non bastano.");
  }
  const byDate = new Map();
  for (const day of attendance.days) {
    const date = String(day?.date || "");
    const parsedDate = date.length === 10 ? new Date(date + "T00:00:00.000Z") : null;
    if (!parsedDate || Number.isNaN(parsedDate.valueOf()) || parsedDate.toISOString().slice(0, 10) !== date ||
        date.slice(0, 7) !== month || byDate.has(date)) {
      return incomplete("Il registro presenze contiene date mancanti, duplicate o fuori competenza.");
    }
    byDate.set(date, day);
  }
  if (byDate.size !== count) return incomplete("Il registro presenze non copre tutti i giorni del mese: non applico detrazioni né stime.");
  let unpaidDayUnits = 0, unpaidHours = 0;
  for (const day of byDate.values()) {
    const days = numeric(day.unpaidDays ?? day.unpaid_days ?? 0);
    const hours = numeric(day.unpaidHours ?? day.unpaid_hours ?? 0);
    if (days === null || hours === null || days < 0 || days > 1 || hours < 0 || hours > 24 || (days > 0 && hours > 0)) {
      return incomplete("Una causale non retribuita ha quantità mancanti, non valide o sovrapposte: occorre controllare lo statino.");
    }
    unpaidDayUnits += days;
    unpaidHours += hours;
  }
  const dailyDeductionCents = Math.round(monthlyFixedCents / 26 * unpaidDayUnits);
  const hourlyDeductionCents = Math.round(monthlyFixedCents / 173 * unpaidHours);
  const unpaidDeductionCents = dailyDeductionCents + hourlyDeductionCents;
  if (unpaidDeductionCents > monthlyFixedCents) return incomplete("Le detrazioni esplicite superano la retribuzione fissa mensile: verifica necessaria.");
  return {
    schema: "turnigpg.hv17-monthly-fixed-entitlement.v1",
    status: "calculated",
    ruleId: archivedRule.id,
    ruleSource: archivedRule.source || null,
    monthlyFixed: Number((monthlyFixedCents / 100).toFixed(2)),
    unpaidDeduction: Number((unpaidDeductionCents / 100).toFixed(2)),
    fixedEntitlement: Number(((monthlyFixedCents - unpaidDeductionCents) / 100).toFixed(2)),
    unpaidDayUnits: Number(unpaidDayUnits.toFixed(2)),
    unpaidHours: Number(unpaidHours.toFixed(2)),
    requiredHours: Number.isFinite(attendance.requiredHours) ? attendance.requiredHours : null,
    requiredHoursSource: attendance.requiredHoursSource || null,
    dailyDivisor: 26, hourlyDivisor: 173,
    note: "Quota fissa mensile ricostruita ai sensi degli artt. 113 e 115 HV17 su registro completo del mese. Ferie, festività, riposi e altre assenze retribuite non vengono detratte. Le voci variabili e il netto restano separati."
  };
}


/**
 * Calculate fixed gross accrued up to a date only when each elapsed date has
 * an explicit payroll day-unit supplied by a verified attendance source.
 * Never infer paid day-units from a shift, a rest label, or elapsed calendar days.
 */
export function calculateHv17FixedAccrualToDate({
  monthlyFixedCents = null,
  competenceDate,
  asOfDate,
  attendance = null,
  archivedRule = null
} = {}) {
  const count = monthDays(competenceDate);
  const month = String(competenceDate || "").slice(0, 7);
  const incomplete = note => ({
    schema: "turnigpg.hv17-fixed-accrual-to-date.v1",
    status: "incomplete",
    asOfDate: asOfDate || null,
    monthlyFixed: Number.isSafeInteger(monthlyFixedCents) ? Number((monthlyFixedCents / 100).toFixed(2)) : null,
    accruedFixed: null,
    payableDayUnits: null,
    note
  });
  if (!count || !/^\d{4}-\d{2}-\d{2}$/.test(String(asOfDate || "")) ||
      asOfDate.slice(0, 7) !== month || !monthDays(asOfDate)) {
    return incomplete("Data di riferimento non valida o fuori dalla competenza.");
  }
  if (!Number.isSafeInteger(monthlyFixedCents) || monthlyFixedCents <= 0) {
    return incomplete("Manca una retribuzione fissa mensile verificata.");
  }
  if (archivedRule?.id !== "HV17-ART113-RETRIBUZIONE-MENSILE") {
    return incomplete("La regola HV17 art. 113 non è stata caricata dall'archivio applicabile: non calcolo quote fisse progressive.");
  }
  if (attendance?.coveragePeriod !== month || !Array.isArray(attendance?.days)) {
    return incomplete("Manca il registro presenze della competenza.");
  }
  const endDate = asOfDate;
  const byDate = new Map();
  for (const day of attendance.days) {
    const date = String(day?.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.slice(0, 7) !== month ||
        !monthDays(date) || byDate.has(date)) {
      return incomplete("Il registro contiene date non valide, duplicate o fuori competenza.");
    }
    byDate.set(date, day);
  }
  let payableDayUnits = 0;
  let unpaidHours = 0;
  for (let dayNumber = 1; dayNumber <= Number(endDate.slice(8, 10)); dayNumber++) {
    const date = month + "-" + String(dayNumber).padStart(2, "0");
    const row = byDate.get(date);
    if (!row) return incomplete("Manca almeno una giornata fino alla data di riferimento.");
    const units = numeric(row.fixedPayDayUnits ?? row.fixed_pay_day_units);
    if (units === null || units < 0 || units > 1) {
      return incomplete("Manca la quota giornaliera retribuibile esplicita per una o più date. Non la deduco dai soli turni.");
    }
    payableDayUnits += units;
    const dayUnpaidHours = numeric(row.unpaidHours ?? row.unpaid_hours ?? 0);
    if (dayUnpaidHours === null || dayUnpaidHours < 0 || dayUnpaidHours > 24 ||
        (dayUnpaidHours > 0 && units === 0)) {
      return incomplete("Le ore di assenza non retribuita non sono coerenti con le quote giornaliere: verifica lo statino.");
    }
    unpaidHours += dayUnpaidHours;
  }
  // Art. 115 uses 26 as the monthly daily-rate divisor. A monthly fixed salary
  // cannot accrue more than 26 daily-rate units, even when the attendance register
  // contains a row for every calendar date (including paid rest days).
  const recordedPayableDayUnits = payableDayUnits;
  payableDayUnits = Math.min(26, payableDayUnits);
  const dailyAccrualCents = Math.round(monthlyFixedCents / 26 * payableDayUnits);
  const hourlyUnpaidDeductionCents = Math.round(monthlyFixedCents / 173 * unpaidHours);
  const accruedCents = dailyAccrualCents - hourlyUnpaidDeductionCents;
  if (accruedCents < 0 || accruedCents > monthlyFixedCents) {
    return incomplete("Le quote giornaliere o le detrazioni superano la retribuzione fissa mensile: verifica necessaria.");
  }
  return {
    schema: "turnigpg.hv17-fixed-accrual-to-date.v1",
    status: "calculated",
    ruleId: archivedRule.id,
    ruleSource: archivedRule.source || null,
    asOfDate: endDate,
    monthlyFixed: Number((monthlyFixedCents / 100).toFixed(2)),
    accruedFixed: Number((accruedCents / 100).toFixed(2)),
    payableDayUnits: Number(payableDayUnits.toFixed(2)),
    recordedPayableDayUnits: Number(recordedPayableDayUnits.toFixed(2)),
    unpaidHours: Number(unpaidHours.toFixed(2)),
    dailyDivisor: 26, hourlyDivisor: 173,
    note: "Quota fissa lorda maturata fino alla data indicata sulle quote giornaliere certificate, con limite massimo di 26 quote mensili secondo il divisore dell’art. 115, e al netto delle sole ore non retribuite esplicitamente registrate. Le giornate di calendario oltre il limite non aumentano la paga fissa mensile. Non include voci variabili, trattenute o netto."
  };
}
