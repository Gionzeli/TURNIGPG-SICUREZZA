/**
 * HV17 GPG premium for a worked weekly rest day.
 * Applies only to explicitly documented weekly-rest work with an explicit
 * recovery date and verified daily rate. Smonto and compensatory rest are
 * deliberately excluded. No missing recovery is inferred.
 */
import { getHv17GpgEconomicRules } from "./hv17-gpg-economic-rules.mjs";

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const d = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}
function dayDifference(from, to) {
  return Math.round((Date.parse(to + "T00:00:00.000Z") - Date.parse(from + "T00:00:00.000Z")) / 86400000);
}

export function calculateHv17WorkedWeeklyRest({ records = [], competenceDate, rules: verifiedRules = null } = {}) {
  if (!Array.isArray(records)) throw new TypeError("records must be an array");
  if (!validDate(competenceDate)) throw new TypeError("competenceDate must be a real YYYY-MM-DD date");
  const rules = Array.isArray(verifiedRules) ? verifiedRules.filter(rule => rule.effectiveFrom <= competenceDate && rule.effectiveTo >= competenceDate) : getHv17GpgEconomicRules({ date: competenceDate });
  const lines = records.map((record, index) => {
    if (!record || !validDate(record.workedDate)) throw new TypeError("record.workedDate must be a real ISO date");
    if (record.restRole !== "weekly_rest") {
      return { index, workedDate: record.workedDate, status: "excluded", reason: "Non è riposo settimanale: smonto e compensativo non rientrano in questo calcolo.", amountCents: 0 };
    }
    if (record.worked !== true) {
      return { index, workedDate: record.workedDate, status: "excluded", reason: "Lavoro nel riposo settimanale non confermato.", amountCents: 0 };
    }
    if (!validDate(record.recoveryDate)) {
      return { index, workedDate: record.workedDate, status: "pending_recovery", reason: "Manca la data effettiva di recupero del riposo.", amountCents: null };
    }
    const days = dayDifference(record.workedDate, record.recoveryDate);
    if (days < 0) throw new RangeError("recoveryDate cannot precede workedDate");
    const code = days <= 7 ? "worked_rest_recovery_by_day7" : "worked_rest_recovery_after_day7";
    const rule = rules.find(item => item.code === code && item.status === "source_verified");
    if (!rule) return { index, workedDate: record.workedDate, recoveryDate: record.recoveryDate, recoveryDays: days, status: "pending_rule", reason: "Regola non disponibile per il periodo.", amountCents: null };
    if (!Number.isSafeInteger(record.dailyRateCents) || record.dailyRateCents <= 0) {
      return { index, workedDate: record.workedDate, recoveryDate: record.recoveryDate, recoveryDays: days, status: "pending_daily_rate", ruleId: rule.id, ratePercent: rule.amount, reason: "Manca la paga giornaliera verificata: importo non calcolato.", amountCents: null };
    }
    const amountCents = Math.round(record.dailyRateCents * rule.amount / 100);
    return { index, workedDate: record.workedDate, recoveryDate: record.recoveryDate, recoveryDays: days, status: "calculated", ruleId: rule.id, ratePercent: rule.amount, dailyRateCents: record.dailyRateCents, amountCents };
  });
  const totalCents = lines.reduce((sum, line) => sum + (line.amountCents || 0), 0);
  return { status: lines.some(line => line.status.startsWith("pending")) ? "partial" : "complete", lines, totalCents, total: Number((totalCents / 100).toFixed(2)), pendingCount: lines.filter(line => line.status.startsWith("pending")).length, note: "Calcolo della sola maggiorazione sul riposo settimanale lavorato. Richiede conferma della causale, del recupero e della paga giornaliera; non include smonto o riposo compensativo." };
}
