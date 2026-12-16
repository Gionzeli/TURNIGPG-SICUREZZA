/**
 * Verifica descrittiva della sequenza GPG 6+1+1.
 * Non trasforma automaticamente una giornata lavorata in straordinario:
 * segnala solo sequenze documentate e giornate da verificare.
 */
const ISO = /^\d{4}-\d{2}-\d{2}$/;
function validDate(value) {
  if (!ISO.test(String(value || ""))) return false;
  const d = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}
function addDays(value, count) {
  const d = new Date(value + "T00:00:00.000Z");
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
}
const WORKED = new Set(["turno", "turno_riposo", "riposo_lavorato", "riposo_compensativo_lavorato"]);
function worked(item) {
  const type = String(item?.type || "turno").toLowerCase();
  return WORKED.has(type) || (item?.rest_worked === true && ["weekly_rest", "compensatory_rest"].includes(item?.rest_role));
}
export function analyzeGpgSixPlusOnePlusOne(shifts = []) {
  if (!Array.isArray(shifts)) throw new TypeError("shifts must be an array");
  const byDate = new Map();
  for (const item of shifts) {
    if (!item || !validDate(item.date)) continue;
    const rows = byDate.get(item.date) || [];
    rows.push(item);
    byDate.set(item.date, rows);
  }
  const days = new Map();
  for (const [date, rows] of byDate) {
    const roles = new Set(rows.map(x => x.rest_role).filter(Boolean));
    const hasWork = rows.some(worked);
    const role = roles.size === 1 ? [...roles][0] : roles.size > 1 ? "conflict" : null;
    days.set(date, { date, hasWork, role, rows: rows.length });
  }
  const dates = [...days.keys()].sort();
  const cycles = [];
  for (const start of dates) {
    const window = Array.from({ length: 8 }, (_, i) => days.get(addDays(start, i)));
    if (window.some(day => !day)) continue;
    const firstSix = window.slice(0, 6);
    const day7 = window[6], day8 = window[7];
    if (!firstSix.every(day => day.hasWork && !["weekly_rest", "smonto", "compensatory_rest"].includes(day.role))) continue;
    const day7RoleValid = day7.role === "weekly_rest" || (day7.role === "smonto" && !day7.hasWork);
    const day8RoleValid = day8.role === "compensatory_rest";
    cycles.push({
      startDate: start, workedDates: firstSix.map(x => x.date),
      seventhDate: day7.date, seventhRole: day7.role, seventhWorked: day7.hasWork,
      eighthDate: day8.date, eighthRole: day8.role, eighthWorked: day8.hasWork,
      status: day7RoleValid && day8RoleValid ? "cycle_confirmed" : "cycle_needs_review",
      reasons: [
        ...(!day7RoleValid ? ["settimo_giorno_non_classificato_come_riposo_o_smonto"] : []),
        ...(!day8RoleValid ? ["ottavo_giorno_non_classificato_come_compensativo"] : [])
      ]
    });
  }
  const ambiguousDates = [...days.values()].filter(day => day.role === "conflict" || day.role === "rest_unspecified").map(day => day.date);
  return {
    status: cycles.length ? (cycles.some(x => x.status !== "cycle_confirmed") ? "review" : "confirmed") : "insufficient_sequence",
    cycles,
    ambiguousDates,
    summary: "Controllo descrittivo su otto date consecutive. Le sequenze incomplete o le giornate lavorate nei riposi richiedono verifica; nessuna maggiorazione o straordinario viene attribuito automaticamente."
  };
}
