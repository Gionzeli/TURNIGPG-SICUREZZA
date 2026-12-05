// Contratto canonico del dominio turni e delle causali di presenza.
const validDate = value => {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(value || ""))) return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
};
const validTime = value => /^(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(String(value || ""));
const TYPES = new Set(["turno", "turno_riposo", "permesso_lavorato", "riposo", "riposo_compensativo", "ferie", "permesso", "malattia"]);
const WORK_TYPES = new Set(["turno", "turno_riposo", "permesso_lavorato"]);
export function normalizeShiftResults(items) {
  if (!Array.isArray(items)) return [];
  const out = [], seen = new Set();
  for (const raw of items) {
    if (!raw || typeof raw !== "object" || !validDate(raw.date)) continue;
    const type = TYPES.has(raw.type) ? raw.type : "turno";
    const start = raw.start_time || "", end = raw.end_time || "";
    if ((start === "") !== (end === "")) continue;
    if (start !== "" && (!validTime(start) || !validTime(end) || start === end)) continue;
    if (WORK_TYPES.has(type) && (!start || !end)) continue;
    const post = String(raw.post || "").replace(/\\s+/g, " ").trim().slice(0, 240);
    if (WORK_TYPES.has(type) && !post) continue;
    const hours = Number(raw.ore ?? raw.hours ?? 0);
    if (!Number.isFinite(hours) || hours < 0 || hours > 48) continue;
    const item = { ...raw, date: raw.date, type, post, start_time: start, end_time: end, ore: hours };
    if (item.service_type) item.service_type = String(item.service_type).slice(0, 60);
    if (item.client) item.client = String(item.client).slice(0, 100);
    if (item.objective) item.objective = String(item.objective).slice(0, 180);
    const key = [item.date, item.type, item.start_time, item.end_time, post.toLocaleLowerCase("it"), hours].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time));
}
