function decimalHours(value) {
  const raw = String(value ?? "").trim().replace(/\s/g, "");
  if (!/^\d+(?:[,.]\d{1,5})?$/.test(raw)) return null;
  const parsed = Number(raw.replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function shiftDurationHours(shift) {
  const matchStart = /^(\d{2}):(\d{2})$/.exec(String(shift.start ?? ""));
  const matchEnd = /^(\d{2}):(\d{2})$/.exec(String(shift.end ?? ""));
  if (!matchStart || !matchEnd) return null;
  const start = Number(matchStart[1]) * 60 + Number(matchStart[2]);
  let end = Number(matchEnd[1]) * 60 + Number(matchEnd[2]);
  if (end <= start) end += 24 * 60;
  if (end - start >= 24 * 60) return null;
  return { start, end };
}

function monthWindow(periodKey) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodKey ?? "")) return null;
  const [year, month] = periodKey.split("-").map(Number);
  const start = Date.UTC(year, month - 1, 1);
  const end = Date.UTC(year, month, 1);
  return { start, end };
}

function clippedShiftMinutes(date, shift, window) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? "");
  if (!parts) return null;
  const [year, month, day] = parts.slice(1).map(Number);
  const midnight = Date.UTC(year, month - 1, day);
  const interval = shiftDurationHours(shift);
  if (!interval) return null;
  const start = midnight + interval.start * 60000;
  const end = midnight + interval.end * 60000;
  return Math.max(0, Math.min(end, window.end) - Math.max(start, window.start)) / 60000;
}

export function compareConfirmedShiftHours(shiftRows, payrollRows, toleranceHours = 0.02) {
  const allShifts = shiftRows.filter(row => row?.type === "shift");
  const allPayroll = payrollRows.filter(row => row?.type === "payroll");
  if (!allShifts.length) return { status: "incomplete", reason: "Nessun turno caricato." };
  if (!allPayroll.length) return { status: "incomplete", reason: "Carica e conferma anche il cedolino." };
  const shiftEmployees = [...new Set(allShifts.map(row => row.employeeKey).filter(Boolean))];
  const payrollEmployees = [...new Set(allPayroll.map(row => row.employeeKey).filter(Boolean))];
  const payrollPeriods = [...new Set(allPayroll.map(row => row.periodKey).filter(Boolean))];
  if (shiftEmployees.length !== 1 || payrollEmployees.length !== 1 || payrollPeriods.length !== 1 ||
      allShifts.some(row => !row.employeeKey || !row.periodKey) ||
      allPayroll.some(row => !row.employeeKey || !row.periodKey)) {
    return { status: "incomplete", reason: "Non riesco a verificare con certezza dipendente e mese su entrambi i documenti: controlla i dati identificativi prima del confronto." };
  }
  if (shiftEmployees[0] !== payrollEmployees[0]) {
    return { status: "mismatch", reason: "I documenti risultano intestati a dipendenti diversi: confronto bloccato." };
  }
  const payrollPeriod = payrollPeriods[0];
  const monthShifts = allShifts.filter(row => row.periodKey === payrollPeriod);
  if (!monthShifts.length) {
    return { status: "mismatch", reason: "Non ci sono turni caricati per il mese del cedolino." };
  }
  const shifts = monthShifts.filter(row => row.confirmed);
  const relevantPayroll = allPayroll.filter(row => row.periodKey === payrollPeriod &&
    ["paid_ordinary_hours", "paid_overtime_hours"].includes(row.fieldKey));
  if (shifts.length !== monthShifts.length) {
    return { status: "incomplete", reason: "Conferma tutte le righe turno del mese del cedolino prima del confronto." };
  }
  if (shifts.some(row => !/^\d{4}-\d{2}-\d{2}$/.test(row.date ?? "") ||
      (!row.restDay && (!Array.isArray(row.shifts) || !row.shifts.length)))) {
    return { status: "incomplete", reason: "Completa date e orari di tutti i turni prima del confronto." };
  }
  const window = monthWindow(payrollPeriod);
  if (!window) return { status: "incomplete", reason: "Mese dei turni non valido." };
  let scheduledMinutes = 0;
  const absoluteIntervals = [];
  for (const row of shifts) {
    const [year, month, day] = row.date.split("-").map(Number);
    const midnight = Date.UTC(year, month - 1, day);
    for (const shift of row.shifts ?? []) {
      const duration = shiftDurationHours(shift);
      if (!duration) return { status: "incomplete", reason: "Uno o più orari turno non sono validi." };
      const minutes = clippedShiftMinutes(row.date, shift, window);
      if (minutes === null) return { status: "incomplete", reason: "Una data o un orario turno non è valido." };
      scheduledMinutes += minutes;
      absoluteIntervals.push({
        start: midnight + duration.start * 60000,
        end: midnight + duration.end * 60000
      });
    }
  }
  absoluteIntervals.sort((a, b) => a.start - b.start);
  for (let index = 1; index < absoluteIntervals.length; index += 1) {
    if (absoluteIntervals[index].start < absoluteIntervals[index - 1].end) {
      return { status: "incomplete", reason: "Sono presenti turni duplicati o sovrapposti, anche tra PDF diversi: correggili prima del confronto." };
    }
  }
  const ordinaryRows = relevantPayroll.filter(row => row.fieldKey === "paid_ordinary_hours");
  const overtimeRows = relevantPayroll.filter(row => row.fieldKey === "paid_overtime_hours");
  if (ordinaryRows.length !== 1 || overtimeRows.length !== 1 ||
      !ordinaryRows[0].confirmed || !overtimeRows[0].confirmed) {
    return {
      status: "incomplete",
      reason: "Per confrontare il totale servono le ore ordinarie e straordinarie del cedolino, entrambe confermate e non ambigue."
    };
  }
  const ordinary = decimalHours(ordinaryRows[0].value);
  const overtime = decimalHours(overtimeRows[0].value);
  if (ordinary === null || overtime === null) {
    return { status: "incomplete", reason: "Formato delle ore del cedolino non riconosciuto: verifica il valore." };
  }
  const scheduledHours = scheduledMinutes / 60;
  const paidHours = ordinary + overtime;
  const differenceHours = scheduledHours - paidHours;
  return {
    status: Math.abs(differenceHours) <= toleranceHours ? "aligned" : "difference",
    scheduledHours: Number(scheduledHours.toFixed(2)),
    paidHours: Number(paidHours.toFixed(2)),
    differenceHours: Number(differenceHours.toFixed(2)),
    toleranceHours
  };
}
