/**
 * Merge app shifts with archived PDF evidence for a single consultant report.
 * Exact time/post slots are counted once. Conflicting causals are kept visible
 * instead of double-counting hours or silently replacing one source.
 */
const norm = value => String(value || "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

function slotKey(shift) {
  const date = String(shift?.date || "");
  const start = String(shift?.start_time || "");
  const end = String(shift?.end_time || "");
  const post = norm(shift?.post);
  if (date && start && end) return [date, start, end, post].join("|");
  return [date, "no-time", String(shift?.type || ""), post].join("|");
}

function evidenceRank(shift) {
  if (shift?.rest_confirmation_source === "user" || shift?.cycle_basis === "user_confirmed") return 3;
  if (shift?.cycle_basis === "explicit_pdf") return 2;
  if (shift?.cycle_basis === "inferred_previous_shift") return 1;
  return 0;
}

export function mergeConsultantShiftSources(appShifts = [], archivedShifts = []) {
  if (!Array.isArray(appShifts) || !Array.isArray(archivedShifts)) {
    throw new TypeError("appShifts and archivedShifts must be arrays");
  }
  const merged = new Map();
  const conflicts = [];
  for (const [source, rows] of [["app", appShifts], ["pdf", archivedShifts]]) {
    for (const raw of rows) {
      if (!raw || typeof raw !== "object" || !raw.date) continue;
      const row = { ...raw };
      const key = slotKey(row);
      const current = merged.get(key);
      if (!current) {
        merged.set(key, { row, source });
        continue;
      }
      const typeConflict = String(current.row.type || "turno") !== String(row.type || "turno");
      const roleConflict = Boolean(current.row.rest_role && row.rest_role &&
        current.row.rest_role !== row.rest_role);
      const basisConflict = Boolean(current.row.cycle_basis === "explicit_pdf" &&
        row.cycle_basis === "explicit_pdf" && current.row.rest_role && row.rest_role &&
        current.row.rest_role !== row.rest_role);
      if (typeConflict || roleConflict || basisConflict) {
        conflicts.push({
          date: row.date,
          start_time: row.start_time || "",
          end_time: row.end_time || "",
          post: row.post || current.row.post || "",
          appType: current.source === "app" ? current.row.type : row.type,
          pdfType: current.source === "pdf" ? current.row.type : row.type,
          appRole: current.source === "app" ? current.row.rest_role || "" : row.rest_role || "",
          pdfRole: current.source === "pdf" ? current.row.rest_role || "" : row.rest_role || "",
          reason: typeConflict ? "causale_diversa" : "ruolo_riposo_diverso"
        });
        // Keep one slot only. Prefer an explicit user confirmation, then the
        // explicit PDF causal; never count a disputed interval twice.
        if (evidenceRank(row) > evidenceRank(current.row)) merged.set(key, { row, source });
        continue;
      }
      const preferred = evidenceRank(row) > evidenceRank(current.row) ? row : current.row;
      const secondary = preferred === row ? current.row : row;
      merged.set(key, {
        row: { ...secondary, ...preferred,
          rest_role: preferred.rest_role || secondary.rest_role || "",
          cycle_basis: preferred.cycle_basis || secondary.cycle_basis || "" },
        source: preferred === row ? source : current.source
      });
    }
  }
  return {
    shifts: [...merged.values()].map(item => item.row).sort((a, b) =>
      String(a.date).localeCompare(String(b.date)) ||
      String(a.start_time || "").localeCompare(String(b.start_time || ""))),
    conflicts
  };
}
