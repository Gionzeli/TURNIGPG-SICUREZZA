/**
 * Progressive base-pay accrual from recorded worked hours.
 * This is an hourly-equivalent progress indicator, not a payroll payslip.
 * It never estimates taxes or treats the full monthly base as already earned.
 */
export function calculateProgressiveBaseAccrual({ days = [], monthlyBase = null, monthlyHours = null } = {}) {
  const base = Number(monthlyBase);
  const hours = Number(monthlyHours);
  if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(hours) || hours <= 0 || !Array.isArray(days)) {
    return { status: "incomplete", monthlyBase: Number.isFinite(base) && base > 0 ? base : null, monthlyHours: null, hourlyRate: null, workedHours: 0, accrued: null, difference: null, reached: null, days: [] };
  }
  const byDate = new Map();
  for (const day of days) {
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(String(day.date || ""))) continue;
    const minutes = Number(day.totalMinutes);
    if (!Number.isFinite(minutes) || minutes <= 0) continue;
    byDate.set(day.date, (byDate.get(day.date) || 0) + minutes);
  }
  const hourlyRate = base / hours;
  let cumulativeMinutes = 0;
  const progression = [...byDate.entries()].sort((a,b) => a[0].localeCompare(b[0])).map(([date, minutes]) => {
    cumulativeMinutes += minutes;
    const workedHours = cumulativeMinutes / 60;
    return { date, dailyHours: minutes / 60, cumulativeHours: workedHours, accrued: Math.round(workedHours * hourlyRate * 100) / 100 };
  });
  const workedHours = cumulativeMinutes / 60;
  const accrued = Math.round(workedHours * hourlyRate * 100) / 100;
  return {
    status: progression.length ? "calculated" : "no_worked_days",
    monthlyBase: Math.round(base * 100) / 100,
    monthlyHours: hours,
    hourlyRate: Math.round(hourlyRate * 100) / 100,
    workedHours: Math.round(workedHours * 100) / 100,
    accrued,
    difference: Math.round((base - accrued) * 100) / 100,
    reached: accrued >= base,
    days: progression,
    note: "Quota equivalente della paga base calcolata sulle ore effettivamente registrate e sul divisore orario impostato. Non è il lordo definitivo del cedolino e non include maggiorazioni o trattenute."
  };
}
