const ABSENCE_CODES = {
  ferie: new Set(["FE", "FERIE"]),
  permessi: new Set(["PE", "PERM", "PERMESSO"]),
  rol: new Set(["ROL"]),
  malattia: new Set(["MAL", "MALATTIA"])
};

function normalizeDate(value) {
  const date = String(value ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

function classifyAbsence(row) {
  const type = String(row?.type ?? "").trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s.-]+/g, "_");
  if (/^ferie$/.test(type)) return "ferie";
  if (/^(?:permesso|permessi)$/.test(type)) return "permessi";
  if (/^rol$/.test(type)) return "rol";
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
      const quantityFields = {
        ferie: ["ferie_hours", "ferie_days"],
        permessi: ["permessi_hours", "permessi_days"],
        rol: ["rol_hours", "rol_days"],
        malattia: ["malattia_hours", "malattia_days"],
        legge_104: ["legge_104_hours", "legge_104_days"],
        congedo_parentale: ["congedo_parentale_hours", "congedo_parentale_days"],
        congedo_maternita: ["congedo_maternita_hours", "congedo_maternita_days"],
        congedo_paternita: ["congedo_paternita_hours", "congedo_paternita_days"],
        infortunio: ["infortunio_hours", "infortunio_days"]
      };
      const fields = quantityFields[category] ?? [];
      const present = fields.filter(field =>
        day[field] !== null && day[field] !== undefined &&
        String(day[field]).trim() !== "" && Number.isFinite(Number(day[field]))
      );
      const quantityField = present.length === 1 ? present[0] : null;
      payrollAbsences.push({
        date,
        category,
        hours: category === "ferie" && Number.isFinite(Number(day.ferie_hours))
          ? Number(day.ferie_hours) : null,
        quantity: quantityField ? Number(day[quantityField]) : null,
        quantityUnit: quantityField?.endsWith("_hours") ? "hours"
          : quantityField?.endsWith("_days") ? "days" : null,
        quantityAmbiguous: present.length > 1,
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

  const leaveCategoryMap = {
    ferie: "ferie",
    permessi: "permessi",
    rol: "rol",
    exFestivities: "exFestivities",
    flexibility: "flexibility",
    bankHours: "bankHours"
  };
  const leaveMovementComparison = [];
  for (const [category, balanceKey] of Object.entries(leaveCategoryMap)) {
    const balance = leaveBalances[balanceKey];
    if (!balance) continue;
    const movementRows = payrollAbsences.filter(item => item.category === category);
    const quantities = movementRows.filter(item => item.quantity !== null);
    const units = new Set(quantities.map(item => item.quantityUnit));
    let status = "quantity-not-provided";
    let recordedUsed = null;
    let difference = null;
    if (movementRows.some(item => item.quantityAmbiguous) || units.size > 1) {
      status = "quantity-unit-ambiguous";
    } else if (balance.unit !== "days" && balance.unit !== "hours") {
      status = "balance-unit-unverified";
    } else if (quantities.length === 0) {
      status = "quantity-not-provided";
    } else if (units.size !== 1 || !units.has(balance.unit)) {
      status = "unit-mismatch";
    } else if (balance.used === null) {
      status = "used-balance-not-provided";
    } else {
      recordedUsed = Math.round(quantities.reduce((sum, item) => sum + item.quantity, 0) * 100) / 100;
      difference = Math.round((recordedUsed - balance.used) * 100) / 100;
      status = Math.abs(difference) <= 0.01 ? "match" : "movement-mismatch";
    }
    leaveMovementComparison.push({
      category,
      balanceUsed: balance.used,
      recordedUsed,
      unit: balance.unit,
      difference,
      status,
      sourceRows: movementRows.length
    });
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
    leaveMovementComparison,
    duplicateEvidence,
    comparisonComplete: attendanceDays.length > 0 && discrepancies.length === 0 && duplicateEvidence.length === 0,
    monetaryCalculationPerformed: false,
    hoursConversionPerformed: false,
    warnings
  };
}
