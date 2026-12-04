// Contratto canonico del dominio turni: rifiuta record incompleti senza
// interferire con la lettura delle buste paga.
const validDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
};
const validTime = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""));
export function normalizeShiftResults(items) {
  if (!Array.isArray(items)) return [];
  const out = [], seen = new Set();
  for (const raw of items) {
    if (!raw || typeof raw !== "object" || !validDate(raw.date) ||
        !validTime(raw.start_time) || !validTime(raw.end_time)) continue;
    const post = String(raw.post || "").replace(/\s+/g, " ").trim().slice(0, 240);
    if (!post) continue;
    const item = { ...raw, date: raw.date, type: "turno", post, start_time: raw.start_time, end_time: raw.end_time };
    if (item.service_type) item.service_type = String(item.service_type).slice(0, 60);
    if (item.client) item.client = String(item.client).slice(0, 100);
    if (item.objective) item.objective = String(item.objective).slice(0, 180);
    const key = [item.date, item.start_time, item.end_time, post.toLocaleLowerCase("it")].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time));
}
