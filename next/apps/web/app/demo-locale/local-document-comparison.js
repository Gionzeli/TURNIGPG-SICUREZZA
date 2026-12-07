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
  return end - start;
}

export function compareConfirmedShiftHours(shiftRows, payrollRows, toleranceHours = 0.02) {
  const allShifts = shiftRows.filter(row => row?.type === "shift");
  const shifts = allShifts.filter(row => row.confirmed);
  const relevantPayroll = payrollRows.filter(row => row?.type === "payroll" &&
    ["paid_ordinary_hours", "paid_overtime_hours"].includes(row.fieldKey));
  if (!allShifts.length) return { status: "incomplete", reason: "Nessun turno caricato." };
  const allPayroll = payrollRows.filter(row => row?.type === "payroll");
  if (!allPayroll.length) return { status: "incomplete", reason: "Carica e conferma anche il cedolino." };
  const shiftEmployees = [...new Set(allShifts.map(row => row.employeeKey).filter(Boolean))];
  const payrollEmployees = [...new Set(allPayroll.map(row => row.employeeKey).filter(Boolean))];
  const shiftPeriods = [...new Set(allShifts.map(row => row.periodKey).filter(Boolean))];
  const payrollPeriods = [...new Set(allPayroll.map(row => row.periodKey).filter(Boolean))];
  if (shiftEmployees.length !== 1 || payrollEmployees.length !== 1 ||
      shiftPeriods.length !== 1 || payrollPeriods.length !== 1) {
    return { status: "incomplete", reason: "Non riesco a verificare con certezza dipendente e mese su entrambi i documenti: controlla i dati identificativi prima del confronto." };
  }
  if (shiftEmployees[0] !== payrollEmployees[0]) {
    return { status: "mismatch", reason: "I documenti risultano intestati a dipendenti diversi: confronto bloccato." };
  }
  if (shiftPeriods[0] !== payrollPeriods[0]) {
    return { status: "mismatch", reason: "Il periodo dei turni non coincide con il mese del cedolino: confronto bloccato." };
  }

  if (shifts.length !== allShifts.length) {
    return { status: "incomplete", reason: "Conferma tutte le righe turno prima del confronto." };
  }
  if (shifts.some(row => !/^\d{4}-\d{2}-\d{2}$/.test(row.date ?? "") ||
      (!row.restDay && (!Array.isArray(row.shifts) || !row.shifts.length)))) {
    return { status: "incomplete", reason: "Completa date e orari di tutti i turni prima del confronto." };
  }
  let scheduledMinutes = 0;
  for (const row of shifts) {
    for (const shift of row.shifts ?? []) {
      const duration = shiftDurationHours(shift);
      if (duration === null || duration <= 0 || duration > 24 * 60) {
        return { status: "incomplete", reason: "Uno o più orari turno non sono validi." };
      }
      scheduledMinutes += duration;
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
