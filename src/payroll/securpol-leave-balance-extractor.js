const BALANCE_ROW_LABELS = [
  ["ferie", /^ferie$/i],
  ["permessi", /^permessi?$/i],
  ["rol", /^rol$/i],
  ["exFestivities", /^(?:fest\.?|ex festivit[aà])$/i],
  ["bankHours", /^(?:banca ore|b\.\s*ore)$/i]
];

function parseItalianAmount(value) {
  const number = Number(String(value).trim().replace(/\./g, "").replace(",", "."));
  return Number.isFinite(number) ? number : null;
}

function readPage(page, index) {
  if (page && typeof page === "object") {
    return {
      text: String(page.text ?? ""),
      pageNumber: Number.isInteger(page.pageNumber) ? page.pageNumber : index + 1
    };
  }
  return { text: String(page ?? ""), pageNumber: index + 1 };
}

/**
 * Extracts the Securpol/Zucchetti leave table only when its four-column
 * header is present. Unit comes from the printed GG/ORE marker; arithmetic
 * is checked only when all four printed values exist.
 */
export function extractSecurpolLeaveBalancesFromPages(pageTexts = []) {
  if (!Array.isArray(pageTexts) || pageTexts.length === 0) {
    return { status: "not-provided", reason: "Testo pagine cedolino Securpol non fornito." };
  }

  const candidates = [];
  for (let pageIndex = 0; pageIndex < pageTexts.length; pageIndex += 1) {
    const page = readPage(pageTexts[pageIndex], pageIndex);
    const lines = page.text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      if (/Residuo\s+AP/i.test(lines[i]) &&
          /Maturato/i.test(lines[i]) &&
          /Goduto/i.test(lines[i]) &&
          /Saldo/i.test(lines[i])) {
        candidates.push({ pageNumber: page.pageNumber, lines, headerIndex: i });
      }
    }
  }

  if (candidates.length !== 1) {
    return {
      status: candidates.length > 1 ? "ambiguous" : "not-found",
      reason: candidates.length > 1
        ? "Trovate più tabelle saldi Securpol: non viene scelta una pagina automaticamente."
        : "Tabella saldi Securpol con intestazioni Residuo AP/Maturato/Goduto/Saldo non riconosciuta."
    };
  }

  const candidate = candidates[0];
  const balances = {};
  const rawRows = [];
  for (let i = candidate.headerIndex + 1; i < Math.min(candidate.lines.length, candidate.headerIndex + 12); i += 1) {
    const line = candidate.lines[i];
    const match = line.match(/^\s*(.*?)\s{2,}(.*)$/);
    if (!match) continue;
    const label = match[1].trim();
    const categoryEntry = BALANCE_ROW_LABELS.find(([, pattern]) => pattern.test(label));
    if (!categoryEntry) continue;
    const category = categoryEntry[0];
    if (balances[category]) {
      return { status: "ambiguous", pageNumber: candidate.pageNumber, reason: "La stessa causale saldi compare più volte nella tabella Securpol." };
    }
    const tokens = [...match[2].matchAll(/\d{1,3}(?:\.\d{3})*(?:,\d{1,5})?|\d+(?:,\d{1,5})?/g)];
    const unitMatch = match[2].match(/\b(GG|ORE)\b/i);
    if (tokens.length !== 4 || !unitMatch) {
      return { status: "ambiguous", pageNumber: candidate.pageNumber, reason: "Riga saldi Securpol incompleta o non associabile alle quattro colonne." };
    }
    const values = tokens.map(token => parseItalianAmount(token[0]));
    if (values.some(value => value === null)) {
      return { status: "ambiguous", pageNumber: candidate.pageNumber, reason: "Importo saldi Securpol non valido." };
    }
    const [opening, accrued, used, residual] = values;
    const unit = unitMatch[1].toUpperCase() === "GG" ? "days" : "hours";
    const expected = Math.round((opening + accrued - used) * 100) / 100;
    const balanceFormulaStatus = expected === Math.round(residual * 100) / 100 ? "match" : "mismatch";
    balances[category] = {
      opening, accrued, used, residual,
      unit,
      balanceFormulaChecked: true,
      balanceFormulaStatus,
      printedLabel: label
    };
    rawRows.push({ label, unit: unitMatch[1].toUpperCase(), values });
  }

  if (!Object.keys(balances).length) {
    return { status: "not-found", pageNumber: candidate.pageNumber, reason: "Tabella saldi trovata ma nessuna causale ferie/permessi riconosciuta." };
  }

  const leave = {};
  for (const [category, row] of Object.entries(balances)) {
    leave[category] = {
      apertura: row.opening,
      maturate: row.accrued,
      godute: row.used,
      residue: row.residual,
      unit: row.unit,
      balanceFormulaChecked: row.balanceFormulaChecked,
      balanceFormulaStatus: row.balanceFormulaStatus
    };
  }

  return {
    status: "extracted",
    pageNumber: candidate.pageNumber,
    balances,
    leave,
    source: "Securpol/Zucchetti — tabella Residuo AP, Maturato, Goduto, Saldo",
    note: "Valori riportati come stampati; il controllo aritmetico non certifica la spettanza contrattuale."
  };
}
