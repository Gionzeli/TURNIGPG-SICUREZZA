const ALLOWED_TYPES = new Set([
  "turno", "turno_riposo", "riposo_lavorato", "riposo_compensativo_lavorato",
  "riposo", "riposo_compensativo", "smonto", "ferie", "permesso", "malattia"
]);
const TIMED_TYPES = new Set(["turno", "turno_riposo", "riposo_lavorato", "riposo_compensativo_lavorato"]);
const REST_ROLES = new Set(["weekly_rest", "smonto", "compensatory_rest", "rest_unspecified"]);
const CYCLE_BASES = new Set(["explicit_pdf", "user_confirmed", "inferred_previous_shift", "unresolved_previous_shift"]);
const timeOk = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""));
const dateOk = value => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1]) &&
    date.getUTCMonth() + 1 === Number(match[2]) &&
    date.getUTCDate() === Number(match[3]);
};

/** Normalizza turni e causali senza trasformare riposi sconosciuti in lavoro. */
export function normalizeShifts(data) {
  const source = Array.isArray(data?.shifts) ? data.shifts : [];
  const seen = new Set(), shifts = [];
  for (const item of source.slice(0, 120)) {
    const date = String(item?.date || "");
    if (!dateOk(date)) continue;
    const start_time = String(item?.start_time || "");
    const end_time = String(item?.end_time || "");
    const rawType = String(item?.type || "").trim().toLowerCase();
    const hasValidTimes = timeOk(start_time) && timeOk(end_time) && start_time !== end_time;
    // If Gemini omits a type, infer "turno" only from a complete time interval.
    const type = ALLOWED_TYPES.has(rawType) ? rawType : (!rawType && hasValidTimes ? "turno" : null);
    if (!type) continue;
    if (TIMED_TYPES.has(type) && !hasValidTimes) continue;
    const post = String(item?.post || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
    const restRole = REST_ROLES.has(item?.rest_role) ? item.rest_role :
      type === "smonto" ? "smonto" :
      ["riposo_compensativo", "riposo_compensativo_lavorato"].includes(type) ? "compensatory_rest" :
      type === "riposo_lavorato" ? "weekly_rest" : null;
    const cycleBasis = CYCLE_BASES.has(item?.cycle_basis) ? item.cycle_basis :
      ["smonto", "riposo_compensativo", "riposo_compensativo_lavorato", "riposo_lavorato"].includes(type) ? "explicit_pdf" : null;
    const key = [date, type, start_time, end_time, post.toLowerCase(), restRole || ""].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    shifts.push({
      date, type, start_time: hasValidTimes ? start_time : "", end_time: hasValidTimes ? end_time : "",
      post, is_night: item?.is_night === true, is_sunday: item?.is_sunday === true,
      ...(restRole ? { rest_role: restRole } : {}),
      ...(cycleBasis ? { cycle_basis: cycleBasis } : {}),
      evidence: String(item?.evidence || "").replace(/[<>]/g, "").slice(0, 180)
    });
  }
  const labels = {};
  for (const key of ["date", "start_time", "end_time", "post"]) {
    const label = String(data?.labels?.[key] || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 48);
    if (label.length >= 3 && !/\d|@|€|iban|codice fiscale|matricola|telefono|email/i.test(label)) labels[key] = label;
  }
  return { shifts, labels, warnings: Array.isArray(data?.warnings) ? data.warnings.map(x => String(x).slice(0, 180)).slice(0, 10) : [] };
}
