import { getHv17Rules } from "./hv17-contract-rules.js";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function validIsoDate(value) {
  if (!ISO_DATE.test(String(value ?? ""))) return false;
  const [year, month, day] = String(value).split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function normalizeHv17EmploymentProfile(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Profilo contrattuale obbligatorio");
  }
  const section = String(input.section ?? "");
  const rules = getHv17Rules(section);
  const level = String(input.level ?? "").trim().toUpperCase();
  if (!rules.levels.includes(level)) {
    throw new TypeError("Livello non valido per la sezione HV17 selezionata");
  }
  const role = String(input.role ?? "").trim();
  if (!role) throw new TypeError("Mansione obbligatoria");
  const employmentType = String(input.employmentType ?? "");
  if (!["full-time", "part-time"].includes(employmentType)) {
    throw new TypeError("Tipo rapporto non valido");
  }
  const scheduleType = String(input.scheduleType ?? "");
  const allowedSchedules = section === "private-security"
    ? ["5+1", "6+1+1", "administrative", "weekly40"]
    : ["weekly40"];
  if (!allowedSchedules.includes(scheduleType)) {
    throw new TypeError("Schema orario non valido per la sezione HV17");
  }
  const weeklyContractMinutes = Number(input.weeklyContractMinutes);
  if (!Number.isInteger(weeklyContractMinutes) || weeklyContractMinutes <= 0 || weeklyContractMinutes > 2400) {
    throw new TypeError("Orario contrattuale settimanale non valido");
  }
  const partTimeRatio = employmentType === "part-time" ? Number(input.partTimeRatio) : 1;
  if (!Number.isFinite(partTimeRatio) || partTimeRatio <= 0 || partTimeRatio > 1) {
    throw new TypeError("Percentuale part-time non valida");
  }
  for (const key of ["effectiveDate", "seniorityStartDate"]) {
    if (!validIsoDate(input[key])) throw new TypeError(key + " non valida");
  }
  const edrStatus = String(input.edrStatus ?? "unknown");
  if (!["fund-paid", "not-funded", "unknown"].includes(edrStatus)) {
    throw new TypeError("Stato E.D.R. non valido");
  }

  const warnings = [];
  if (!input.province || !input.municipality) warnings.push("Provincia e Comune mancanti: addizionali locali non calcolabili.");
  if (edrStatus === "unknown") warnings.push("Verificare il versamento al Fondo sanitario prima di includere l'E.D.R.");
  if (section === "private-security" && scheduleType === "6+1+1" && input.fourthNovemberLeave) {
    warnings.push("Nel sistema 6+1+1 il permesso del 4 novembre può essere assorbito dallo schema orario.");
  }

  return {
    ccnl: "HV17",
    section,
    level,
    role,
    employmentType,
    partTimeRatio,
    scheduleType,
    weeklyContractMinutes,
    dailyOrdinaryMinutes: section === "private-security" ? ({ "5+1": 420, "6+1+1": 435, administrative: 480 }[scheduleType] ?? null) : null,
    effectiveDate: input.effectiveDate,
    seniorityStartDate: input.seniorityStartDate,
    edrStatus,
    province: String(input.province ?? "").trim().toUpperCase() || null,
    municipality: String(input.municipality ?? "").trim() || null,
    patronSaintDate: input.patronSaintDate && validIsoDate(input.patronSaintDate) ? input.patronSaintDate : null,
    warnings
  };
}
