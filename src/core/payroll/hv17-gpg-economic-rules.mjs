/**
 * HV17 GPG economic rules transcribed from the published CCNL reference.
 * Rules are dated and carry applicability conditions. The engine must not apply
 * a rule until the required shift/post/recovery facts are present.
 */
const SOURCE = "https://fisascatcislromaelazio.it/contratti/vigilanza-privata";
const FROM = "2023-06-01";
const TO = "2026-12-31";

export const HV17_GPG_ECONOMIC_RULES = Object.freeze([
  { id: "HV17-GPG-OVERTIME-WEEKDAY", code: "overtime_weekday", label: "Straordinario feriale", amount: 30, unit: "PERCENT", status: "source_verified", effectiveFrom: FROM, effectiveTo: TO, basis: "normal_hourly_rate", conditions: ["Ore oltre l'orario contrattuale", "Verificare autorizzazione e banca ore"], source: SOURCE },
  { id: "HV17-GPG-OVERTIME-REST", code: "overtime_weekly_rest", label: "Straordinario nel giorno di riposo settimanale", amount: 35, unit: "PERCENT", status: "source_verified", effectiveFrom: FROM, effectiveTo: TO, basis: "normal_hourly_rate", conditions: ["Giornata qualificata come riposo settimanale", "Verificare autorizzazione e recupero"], source: SOURCE },
  { id: "HV17-GPG-OVERTIME-HOLIDAY", code: "overtime_holiday", label: "Straordinario festivo", amount: 40, unit: "PERCENT", status: "source_verified", effectiveFrom: FROM, effectiveTo: TO, basis: "normal_hourly_rate", conditions: ["Festività legale o Santo Patrono", "Ore oltre l'orario contrattuale"], source: SOURCE },
  { id: "HV17-GPG-HOLIDAY-WORK", code: "holiday_work", label: "Lavoro festivo", amount: 35, unit: "PERCENT", status: "source_verified", effectiveFrom: FROM, effectiveTo: TO, basis: "normal_hourly_rate", conditions: ["Festività legale o Santo Patrono", "Non confondere con straordinario festivo"], source: SOURCE },
  { id: "HV17-GPG-SUNDAY", code: "sunday_allowance", label: "Indennità lavoro domenicale", amount: 0.71, unit: "EUR_PER_HOUR", status: "source_verified", effectiveFrom: FROM, effectiveTo: TO, conditions: ["Una quota per ogni ora effettivamente lavorata nella domenica di calendario"], source: SOURCE },
  { id: "HV17-GPG-NIGHT-FIXED", code: "night_allowance_fixed", label: "Indennità servizio notturno a piantonamento fisso", amount: 4.18, unit: "EUR_PER_SERVICE_DATE", status: "source_verified", effectiveFrom: FROM, effectiveTo: TO, conditions: ["Servizio notturno di piantonamento fisso, sala conta o centrale operativa", "Massimo una quota per giornata di servizio"], source: SOURCE },
  { id: "HV17-GPG-NIGHT-ROAD", code: "night_allowance_road", label: "Indennità servizio notturno zona stradale / trasporto valori", amount: 5.61, unit: "EUR_PER_SERVICE_DATE", status: "source_verified", effectiveFrom: FROM, effectiveTo: TO, conditions: ["Servizio notturno di zona stradale o trasporto e scorta valori", "Massimo una quota per giornata di servizio"], source: SOURCE },
  { id: "HV17-GPG-RISK-ROAD-DAY", code: "risk_allowance_road_day", label: "Indennità rischio zona stradale / trasporto valori / piantonamento bancario antirapina diurno", amount: 3.12, unit: "EUR_PER_SERVICE_DATE", status: "source_verified", effectiveFrom: FROM, effectiveTo: TO, conditions: ["Presenza diurna in zona stradale, trasporto e scorta valori o piantonamento bancario antirapina", "Non dedurre il tipo di servizio dal solo nome della postazione"], source: SOURCE },
  { id: "HV17-GPG-RISK-FIXED-DAY", code: "risk_allowance_fixed_day", label: "Indennità rischio piantonamento fisso diurno", amount: 0.65, unit: "EUR_PER_SERVICE_DATE", status: "source_verified", effectiveFrom: FROM, effectiveTo: TO, conditions: ["Presenza diurna in piantonamento fisso, sala conta o centrale operativa", "Non cumulabile con indennità di lavoro notturno", "Computabile soltanto ai fini della tredicesima"], source: SOURCE },
  { id: "HV17-GPG-WEEKLY-REST-RECOVERY-7", code: "worked_rest_recovery_by_day7", label: "Lavoro nel riposo settimanale con recupero entro il settimo giorno", amount: 30, unit: "PERCENT", status: "source_verified", effectiveFrom: FROM, effectiveTo: TO, basis: "daily_rate", conditions: ["Riposo settimanale effettivamente lavorato", "Recupero del riposo entro il settimo giorno"], source: SOURCE },
  { id: "HV17-GPG-WEEKLY-REST-RECOVERY-AFTER7", code: "worked_rest_recovery_after_day7", label: "Lavoro nel riposo settimanale con recupero oltre il settimo giorno", amount: 40, unit: "PERCENT", status: "source_verified", effectiveFrom: FROM, effectiveTo: TO, basis: "daily_rate", conditions: ["Riposo settimanale effettivamente lavorato", "Recupero oltre il settimo giorno"], source: SOURCE }
]);

export function getHv17GpgEconomicRules({ date } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) throw new TypeError("date must be YYYY-MM-DD");
  const parsed = new Date(date + "T00:00:00.000Z");
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) throw new TypeError("date must be a real YYYY-MM-DD date");
  return HV17_GPG_ECONOMIC_RULES.filter(rule => rule.effectiveFrom <= date && rule.effectiveTo >= date);
}
