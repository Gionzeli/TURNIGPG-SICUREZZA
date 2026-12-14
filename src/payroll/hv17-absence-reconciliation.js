const ABSENCE_CODES = {
  ferie: new Set(["FE", "FERIE"]),
  permessi: new Set(["PE", "PERM", "PERMESSO", "ROL"]),
  malattia: new Set(["MAL", "MALATTIA"])
};

function normalizeDate(value) {
  const date = String(value ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

function classifyAbsence(row) {
  const type = String(row?.type ?? "").trim().toLowerCase()
    .normalize("NFD").replace(/[\\u0300-\\u036f]/g, "")
    .replace(/[\\s.-]+/g, "_");
  if (/^ferie$/.test(type)) return "ferie";
  if (/^(?:permesso|permessi|rol)$/.test(type)) return "permessi";
  if (/^malattia$/.test(type)) return "malattia";
  if (/^(?:104|l_?104|legge_?104|permesso_?104|perm_?104)$/.test(type)) return "legge_104";
  if (/^(?:congedo_?parentale|parentale)$/.test(type)) return "congedo_parentale";
  if (/^(?:congedo_?maternita|maternita)$/.test(type)) return "congedo_maternita";
  if (/^(?:congedo_?paternita|paternita)$/.test(type)) return "congedo_paternita";
  if (/^(?:infortunio|infortunio_sul_lavoro)$/.test(type)) return "infortunio";
  if (/^riposo$/.test(type)) return "riposo";
  if (/^riposo_compensativo$/.test(type)) return "riposo_compensativo";
  return null;
}

function attendanceAbsenceTypes(day) {
  const codes = Array.isArray(day?.codes) ? day.codes.map(x => String(x).trim().toUpperCase()) : [];
  const found = [];
  for (const [type, accepted] of Object.entries(ABSENCE_CODES)) {
    if (codes.some(code => accepted.has(code))) found.push(type);
  }
  const explicitType = String(day?.absence_type ?? day?.type ?? "").trim().toLowerCase();
  const explicitCategory = classifyAbsence({ type: explicitType });
  if (explicitCategory && !found.includes(explicitCategory)) found.push(explicitCategory);
  if (Number(day?.ferie_hours) > 0 && !found.includes("ferie")) found.push("ferie");
  return found;
}

/**
 * Reconciles only explicit absence codes/dates and leave balances from the
 * protected payroll reader. It does not infer a missing day as zero hours,
 * and does not convert leave days to hours.
 */
export function reconcileHv17Absences({ shiftResult, payrollResult }) {
  if (!shiftResult || !Array.isArray(shiftResult.shifts)) {
    throw new TypeError("Risultato lettore turni non valido");
  }
  if (!payrollResult || !Array.isArray(payrollResult.payroll_items)) {
    throw new TypeError("Risultato lettore cedolino non valido");
  }

  const warnings = [];
  const shiftAbsences = [];
  for (const row of shiftResult.shifts) {
    if (String(row?.type ?? "") === "turno") continue;
    const date = normalizeDate(row?.date);
    const category = classifyAbsence(row);
    if (!date || !category) {
      warnings.push({ source: "lettore turni", reason: "Causale assenza non riconosciuta o data non valida.", row });
      continue;
    }
    shiftAbsences.push({ date, category, source: "turni PDF" });
  }

  const attendanceDays = Array.isArray(payrollResult.attendance?.days)
    ? payrollResult.attendance.days : [];
  const payrollAbsences = [];
  for (const day of attendanceDays) {
    const date = normalizeDate(day?.date);
    if (!date) {
      warnings.push({ source: "lettore cedolino", reason: "Data presenze non valida.", row: day });
      continue;
    }
    for (const category of attendanceAbsenceTypes(day)) {
      payrollAbsences.push({
        date,
        category,
        hours: category === "ferie" && Number.isFinite(Number(day.ferie_hours))
          ? Number(day.ferie_hours) : null,
        source: "presenze cedolino"
      });
    }
  }

  const shiftByDate = new Map();
  for (const item of shiftAbsences) {
    const key = item.date + "|" + item.category;
    shiftByDate.set(key, (shiftByDate.get(key) ?? 0) + 1);
  }
  const payrollByDate = new Map();
  for (const item of payrollAbsences) {
    const key = item.date + "|" + item.category;
    payrollByDate.set(key, (payrollByDate.get(key) ?? 0) + 1);
  }

  const duplicateEvidence = [];
  for (const [key, count] of shiftByDate) {
    if (count > 1) duplicateEvidence.push({ source: "turni PDF", key, count });
  }
  for (const [key, count] of payrollByDate) {
    if (count > 1) duplicateEvidence.push({ source: "presenze cedolino", key, count });
  }
  if (duplicateEvidence.length) {
    warnings.push({
      source: "riconciliazione assenze",
      reason: "Rilevate causali duplicate nella stessa data: il confronto usa la presenza della causale, non il numero di righe; verificare i duplicati prima della quadratura.",
      duplicates: duplicateEvidence
    });
  }

  const allKeys = new Set([...shiftByDate.keys(), ...payrollByDate.keys()]);
  const dailyComparison = [...allKeys].sort().map(key => {
    const [date, category] = key.split("|");
    const inShifts = (shiftByDate.get(key) ?? 0) > 0;
    const inPayroll = (payrollByDate.get(key) ?? 0) > 0;
    return {
      date, category,
      inShiftPdf: inShifts,
      inPayrollAttendance: inPayroll,
      status: inShifts === inPayroll ? "match" : inShifts ? "missing-from-payroll" : "missing-from-shifts"
    };
  });

  const leave = payrollResult.leave && typeof payrollResult.leave === "object"
    ? payrollResult.leave : null;
  const leaveBalances = {};
  if (leave) {
    for (const category of ["ferie", "permessi", "rol", "exFestivities", "flexibility", "bankHours"]) {
      const row = leave[category];
      if (!row || typeof row !== "object") continue;
      leaveBalances[category] = {
        opening: row.apertura !== null && row.apertura !== undefined && Number.isFinite(Number(row.apertura)) ? Number(row.apertura) : null,
        accrued: row.maturate !== null && row.maturate !== undefined && Number.isFinite(Number(row.maturate)) ? Number(row.maturate) : null,
        used: row.godute !== null && row.godute !== undefined && Number.isFinite(Number(row.godute)) ? Number(row.godute) : null,
        residual: row.residue !== null && row.residue !== undefined && Number.isFinite(Number(row.residue)) ? Number(row.residue) : null,
        unit: row.unit === "days" || row.unit === "hours" ? row.unit : "reader-unit-unverified",
        balanceFormulaChecked: row.balanceFormulaChecked === true,
        balanceFormulaStatus: row.balanceFormulaStatus ?? "not-checked"
      };
    }
  }

  const discrepancies = dailyComparison.filter(item => item.status !== "match");
  if (!attendanceDays.length) {
    warnings.push({
      source: "lettore cedolino",
      reason: "Il cedolino non contiene un calendario presenze utilizzabile: confronto giornaliero delle assenze non disponibile."
    });
  }
  if (!leave) {
    warnings.push({
      source: "lettore cedolino",
      reason: "Saldi ferie/permessi non riconosciuti: non vengono stimati."
    });
  } else {
    const formulaIssues = Object.entries(leaveBalances)
      .filter(([, row]) => row.balanceFormulaStatus === "mismatch")
      .map(([category]) => category);
    const formulaIncomplete = Object.entries(leaveBalances)
      .filter(([, row]) => row.balanceFormulaStatus === "not-checkable-incomplete-values")
      .map(([category]) => category);
    warnings.push({
      source: "lettore cedolino",
      reason: "I saldi sono riportati come stampati. La formula apertura + maturato - goduto = residuo viene verificata soltanto quando tutti e quattro i valori sono espliciti e nella stessa unità.",
      formulaMismatches: formulaIssues,
      formulaNotCheckable: formulaIncomplete
    });
  }

  return {
    shiftAbsences,
    payrollAbsences,
    dailyComparison,
    discrepancies,
    leaveBalances,
    duplicateEvidence,
    comparisonComplete: attendanceDays.length > 0 && discrepancies.length === 0 && duplicateEvidence.length === 0,
    monetaryCalculationPerformed: false,
    hoursConversionPerformed: false,
    warnings
  };
}
