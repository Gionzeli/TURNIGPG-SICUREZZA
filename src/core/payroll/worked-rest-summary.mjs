/**
 * Riepiloga i riposi lavorati per data, usando le causali e i ruoli
 * già definiti dal classificatore GPG. Non deduce riposi dalle sole ore.
 * Un giorno con causali settimanali e compensative in conflitto resta da verificare.
 */
export function summarizeWorkedRestDays(records = []) {
  const byDate = new Map();
  for (const record of records) {
    const data = record?.data ?? record;
    if (!data || typeof data.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) continue;
    const type = String(data.type || "").trim().toLowerCase();
    const role = String(data.rest_role || "").trim().toLowerCase();
    const explicitWorkedType = type === "turno_riposo" || type === "riposo_lavorato" ||
      type === "riposo_compensativo_lavorato";
    if (role === "smonto" || type === "smonto") continue;
    const worked = explicitWorkedType || data.rest_worked === true || data.is_rest_not_enjoyed === true;
    if (!worked) continue;
    const kinds = byDate.get(data.date) || new Set();
    let kind = null;
    if (explicitWorkedType) kind = type === "riposo_compensativo_lavorato" ? "compensatory" : "weekly";
    else if (role === "weekly_rest") kind = "weekly";
    else if (role === "compensatory_rest") kind = "compensatory";
    else if (data.is_rest_not_enjoyed === true && data.rest_not_enjoyed_type === "compensativo") kind = "compensatory";
    else if (data.is_rest_not_enjoyed === true && data.rest_not_enjoyed_type === "settimanale") kind = "weekly";
    if (kind) kinds.add(kind);
    else kinds.add("unclassified");
    byDate.set(data.date, kinds);
  }
  const result = { weekly: 0, compensatory: 0, unclassified: 0, conflicts: 0 };
  for (const kinds of byDate.values()) {
    const weekly = kinds.has("weekly");
    const compensatory = kinds.has("compensatory");
    if (weekly && compensatory) result.conflicts++;
    else if (weekly) result.weekly++;
    else if (compensatory) result.compensatory++;
    else if (kinds.has("unclassified")) result.unclassified++;
  }
  return result;
}
