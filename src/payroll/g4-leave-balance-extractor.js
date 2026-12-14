const BALANCE_FIELDS = [
  ["ferie.opening", /FERIE\s+A\.P\./i],
  ["ferie.accrued", /FERIE\s+MAT\./i],
  ["ferie.used", /FERIE\s+GOD\./i],
  ["ferie.residual", /FERIE\s+RES\./i],
  ["permessi.opening", /PERMESSI\s+A\.P\./i],
  ["permessi.accrued", /PERMESSI\s+MAT\./i],
  ["permessi.used", /PERMESSI\s+GOD\./i],
  ["permessi.residual", /PERMESSI\s+RES\./i],
  ["rol.opening", /ROL\s+A\.P\./i],
  ["rol.accrued", /ROL\s+MAT\./i],
  ["rol.used", /ROL\.?\s+GOD\./i],
  ["rol.residual", /ROL\.?\s+RES\./i],
  ["exFestivities.opening", /FEST\.?\s+A\.P\./i],
  ["exFestivities.accrued", /FEST\.?\s+MAT\./i],
  ["exFestivities.used", /FEST\.?\s+GOD\./i],
  ["exFestivities.residual", /FEST\.?\s+RES\./i],
  ["flexibility.opening", /FLESS\.?\s+A\.P\./i],
  ["flexibility.accrued", /FLESS\.?\s+MAT\./i],
  ["flexibility.used", /FLESS\.?\s+GOD\./i],
  ["flexibility.residual", /FLESS\.?\s+RES\./i],
  ["bankHours.opening", /B\.?\s*ORE\s+A\.P\./i],
  ["bankHours.accrued", /B\.?\s*ORE\s+MAT\./i],
  ["bankHours.used", /B\.?\s*ORE\s+GOD\./i],
  ["bankHours.residual", /B\.?\s*ORE\s+RES\./i]
];

function parseItalianAmount(value) {
  const normalized = String(value).trim().replace(/\./g, "").replace(",", ".");
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function amountTokens(line) {
  return [...line.matchAll(/\d{1,3}(?:\.\d{3})*(?:,\d{1,5})?|\d+(?:,\d{1,5})?/g)]
    .map(match => ({ raw: match[0], index: match.index, value: parseItalianAmount(match[0]) }));
}

function emptyBalances() {
  return {
    ferie: { opening: null, accrued: null, used: null, residual: null, unit: "reader-unit-unverified", balanceFormulaChecked: false, balanceFormulaStatus: "not-checked" },
    permessi: { opening: null, accrued: null, used: null, residual: null, unit: "reader-unit-unverified" },
    rol: { opening: null, accrued: null, used: null, residual: null, unit: "reader-unit-unverified" },
    exFestivities: { opening: null, accrued: null, used: null, residual: null, unit: "reader-unit-unverified" },
    flexibility: { opening: null, accrued: null, used: null, residual: null, unit: "reader-unit-unverified" },
    bankHours: { opening: null, accrued: null, used: null, residual: null, unit: "reader-unit-unverified" }
  };
}

/**
 * Reads the G4 Cedolino TS leave-balance grid from already extracted page text.
 * It preserves blank cells as null and never assumes whether the printed unit
 * is hours or days. It does not read PDFs or alter the operational reader.
 */
export function extractG4LeaveBalancesFromPages(pageTexts = []) {
  if (!Array.isArray(pageTexts) || pageTexts.length === 0) {
    return { status: "not-provided", reason: "Testo pagine cedolino G4 non fornito." };
  }

  const candidates = [];
  for (let pageIndex = 0; pageIndex < pageTexts.length; pageIndex += 1) {
    const page = pageTexts[pageIndex];
    const pageText = page && typeof page === "object" ? page.text : page;
    const pageNumber = page && typeof page === "object" && Number.isInteger(page.pageNumber) ? page.pageNumber : pageIndex + 1;
    const lines = String(pageText ?? "").split(/\r?\n/);
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const header = lines[lineIndex];
      const columns = [];
      for (const [field, pattern] of BALANCE_FIELDS) {
        const match = pattern.exec(header);
        if (match) columns.push({ field, index: match.index });
      }
      if (columns.filter(column => column.field.startsWith("ferie.") || column.field.startsWith("permessi.") || column.field.startsWith("rol.")).length === 12) {
        candidates.push({ pageNumber, lines, lineIndex, columns });
      }
    }
  }

  if (candidates.length !== 1) {
    return {
      status: candidates.length > 1 ? "ambiguous" : "not-found",
      reason: candidates.length > 1
        ? "Trovate più griglie ferie/permessi G4: non viene scelta una pagina automaticamente."
        : "Griglia ferie/permessi G4 non riconosciuta."
    };
  }

  const candidate = candidates[0];
  let valuesLine = null;
  let values = [];
  for (let offset = 1; offset <= 5 && candidate.lineIndex + offset < candidate.lines.length; offset += 1) {
    const line = candidate.lines[candidate.lineIndex + offset];
    const tokens = amountTokens(line);
    if (tokens.length > 0) {
      valuesLine = line;
      values = tokens;
      break;
    }
  }
  if (!valuesLine || values.length > candidate.columns.length) {
    return { status: "ambiguous", pageNumber: candidate.pageNumber, reason: "Riga valori della griglia G4 non riconosciuta senza ambiguità." };
  }

  const balances = emptyBalances();
  const assigned = new Set();
  for (const token of values) {
    let nearest = null;
    let distance = Number.POSITIVE_INFINITY;
    for (const column of candidate.columns) {
      const nextDistance = Math.abs(token.index - column.index);
      if (nextDistance < distance) {
        nearest = column;
        distance = nextDistance;
      }
    }
    if (!nearest || distance > 18 || assigned.has(nearest.field) || token.value === null) {
      return { status: "ambiguous", pageNumber: candidate.pageNumber, reason: "Una o più quantità non sono associabili con certezza alle colonne della griglia G4." };
    }
    assigned.add(nearest.field);
    const [category, field] = nearest.field.split(".");
    balances[category][field] = token.value;
  }

  // Check the printed monthly movement identity only when all four
  // columns are explicitly present. Blank cells remain unknown, not zero.
  for (const balance of Object.values(balances)) {
    const complete = [balance.opening, balance.accrued, balance.used, balance.residual]
      .every(value => value !== null && Number.isFinite(value));
    balance.balanceFormulaChecked = complete;
    balance.balanceFormulaStatus = complete
      ? (Math.round((balance.opening + balance.accrued - balance.used) * 100) / 100 ===
         Math.round(balance.residual * 100) / 100 ? "match" : "mismatch")
      : "not-checkable-incomplete-values";
  }

  const mappedCount = assigned.size;
  if (mappedCount === 0) {
    return { status: "not-found", pageNumber: candidate.pageNumber, reason: "Nessun saldo ferie/permessi valorizzato nella griglia G4." };
  }

  const leave = {
    ferie: { maturate: balances.ferie.accrued, godute: balances.ferie.used, residue: balances.ferie.residual, apertura: balances.ferie.opening },
    permessi: { maturate: balances.permessi.accrued, godute: balances.permessi.used, residue: balances.permessi.residual, apertura: balances.permessi.opening },
    rol: { maturate: balances.rol.accrued, godute: balances.rol.used, residue: balances.rol.residual, apertura: balances.rol.opening },
    exFestivities: { maturate: balances.exFestivities.accrued, godute: balances.exFestivities.used, residue: balances.exFestivities.residual, apertura: balances.exFestivities.opening },
    flexibility: { maturate: balances.flexibility.accrued, godute: balances.flexibility.used, residue: balances.flexibility.residual, apertura: balances.flexibility.opening },
    bankHours: { maturate: balances.bankHours.accrued, godute: balances.bankHours.used, residue: balances.bankHours.residual, apertura: balances.bankHours.opening }
  };

  return {
    status: "extracted",
    pageNumber: candidate.pageNumber,
    mappedCount,
    unit: "reader-unit-unverified",
    balances,
    leave,
    source: "G4 Cedolino TS — griglia saldi ferie/permessi/ROL/FEST/FLESS/B.ORE",
    note: "Valori riportati come stampati; unità, formula del saldo e periodo di maturazione non sono dedotti."
  };
}
