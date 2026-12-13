function parseHoursMinutes(value) {
  const match = /^(\d{1,4}),(\d{2})$/.exec(String(value ?? "").trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || minutes > 59) return null;
  return Math.round((hours * 60 + minutes) / 60 * 10000) / 10000;
}

/** Reads the attendance-summary row printed on the first Securpol Zucchetti page. */
export function extractSecurpolAttendanceSummary(pages = []) {
  if (!Array.isArray(pages)) throw new TypeError("Pagine statino presenze non valide");
  const candidates = [];
  for (const page of pages) {
    const text = String(page?.text ?? "");
    const ordinary = /Ore\s+ordinarie\s+(\d{1,4},\d{2})\s*hm/i.exec(text);
    const vacation = /FERIE\s+(\d{1,4},\d{2})\s*hm/i.exec(text);
    const overtime = /STRAORDINARIO\s+(\d{1,4},\d{2})\s*hm/i.exec(text);
    if (!ordinary && !vacation && !overtime) continue;
    if (!ordinary || !vacation || !overtime) {
      candidates.push({ status: "manual-review", pageNumber: Number(page?.pageNumber) || null, reason: "Riepilogo presenze Securpol incompleto." });
      continue;
    }
    const values = {
      ordinaryHours: parseHoursMinutes(ordinary[1]),
      vacationHours: parseHoursMinutes(vacation[1]),
      overtimeHours: parseHoursMinutes(overtime[1])
    };
    if (Object.values(values).some(value => value === null)) {
      candidates.push({ status: "manual-review", pageNumber: Number(page?.pageNumber) || null, reason: "Formato ore/minuti non valido nel riepilogo presenze." });
      continue;
    }
    candidates.push({
      status: "extracted",
      pageNumber: Number(page?.pageNumber) || null,
      raw: { ordinary: ordinary[1], vacation: vacation[1], overtime: overtime[1] },
      values,
      source: "SECURPOL-ZUCCHETTI-attendance-summary-v1"
    });
  }
  if (candidates.length === 0) return { status: "not-found", values: null, reason: "Riepilogo presenze Securpol non trovato." };
  if (candidates.length !== 1 || candidates[0].status !== "extracted") {
    return { status: "manual-review", values: null, candidates, reason: "Riepilogo presenze assente, incompleto o duplicato." };
  }
  return candidates[0];
}

/** Compares the explicit overtime summary with the single mapped Securpol overtime row. */
export function compareSecurpolAttendanceOvertime({ attendanceSummary, payrollLines = [], toleranceHours = 0.02 }) {
  if (!attendanceSummary || attendanceSummary.status !== "extracted") {
    return { status: "manual-review", attendanceOvertimeHours: null, payrollOvertimeHours: null, differenceHours: null, reason: attendanceSummary?.reason ?? "Riepilogo presenze non disponibile." };
  }
  const rows = payrollLines.filter(line => line?.payrollRole === "overtime-30" && line.quantityUnit === "hours");
  if (rows.length !== 1 || rows[0].quantity === null || rows[0].quantity === undefined) {
    return { status: "manual-review", attendanceOvertimeHours: attendanceSummary.values.overtimeHours, payrollOvertimeHours: null, differenceHours: null, reason: rows.length === 0 ? "Voce straordinario 30% non trovata nel cedolino." : "Più righe o quantità straordinario ambigue nel cedolino." };
  }
  const payrollHours = Number(rows[0].quantity);
  const attendanceHours = attendanceSummary.values.overtimeHours;
  const difference = Math.round((payrollHours - attendanceHours) * 10000) / 10000;
  const tolerance = Number(toleranceHours);
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new TypeError("Tolleranza straordinario non valida");
  return {
    status: Math.abs(difference) <= tolerance ? "match" : "hours-mismatch",
    attendanceOvertimeHours: attendanceHours,
    payrollOvertimeHours: payrollHours,
    differenceHours: difference,
    payrollCode: rows[0].code,
    payrollLabel: rows[0].label,
    reason: Math.abs(difference) <= tolerance ? null : "Ore straordinarie del riepilogo presenze e del cedolino non coincidono."
  };
}