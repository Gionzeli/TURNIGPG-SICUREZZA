/**
 * Rebuild PDF.js text items into reading rows for payroll tables.
 * Coordinates are PDF points; rows are grouped only when baselines are close.
 */
export function pdfTextItemsToLines(items, tolerance = 2.2) {
  if (!Array.isArray(items)) throw new TypeError("Elementi PDF non validi");
  if (!Number.isFinite(tolerance) || tolerance <= 0) throw new TypeError("Tolleranza righe non valida");
  const positioned = items.filter(item =>
    String(item?.str ?? "").trim() &&
    Array.isArray(item?.transform) &&
    item.transform.length >= 6 &&
    Number.isFinite(Number(item.transform[4])) &&
    Number.isFinite(Number(item.transform[5]))
  );
  if (positioned.length === 0) {
    return items.map(item => String(item?.str ?? "").trim()).filter(Boolean).join(" ");
  }
  const ordered = [...positioned].sort((a, b) =>
    Number(b.transform[5]) - Number(a.transform[5]) ||
    Number(a.transform[4]) - Number(b.transform[4])
  );
  const rows = [];
  for (const item of ordered) {
    const x = Number(item.transform[4]);
    const y = Number(item.transform[5]);
    let row = rows.find(candidate => Math.abs(candidate.y - y) <= tolerance);
    if (!row) {
      row = { y, items: [] };
      rows.push(row);
    }
    row.items.push({ x, text: String(item.str).trim() });
  }
  return rows
    .map(row => row.items.sort((a, b) => a.x - b.x).map(item => item.text).filter(Boolean).join(" "))
    .filter(Boolean)
    .join("\n");
}
