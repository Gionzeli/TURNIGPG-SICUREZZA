function parseItalianMoney(value) {
  const parsed = Number(String(value).replace(/\./g, "").replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) / 100 : null;
}

function amountAfter(text, marker, maxDistance = 180) {
  const index = marker.exec(text);
  if (!index) return null;
  const tail = text.slice(index.index + index[0].length, index.index + index[0].length + maxDistance);
  const match = /(?:^|\s)(\d{1,3}(?:\.\d{3})*,\d{2,5}|\d+,\d{2,5})(?!\d)/.exec(tail);
  return match ? parseItalianMoney(match[1]) : null;
}

/**
 * Extracts only explicitly labelled amounts from the sampled G4 payroll
 * header. P.B.T.C. is kept under its printed name and is NOT asserted to be
 * the contractual minimum. The reader never infers level or entitlement.
 */
export function extractG4FixedPayHeader(pages) {
  if (!Array.isArray(pages)) throw new TypeError("Pagine cedolino non valide");
  const matches = [];
  for (const page of pages) {
    const text = String(page?.text ?? "");
    if (!/RETRIBUZIONE\s+DI\s+FATTO/i.test(text) ||
        !/P\.B\.T\.C\./i.test(text) ||
        !/SCATTI\s+ANZ/i.test(text)) continue;
    const remunerationFact = amountAfter(text, /RETRIBUZIONE\s+DI\s+FATTO/i);
    const pbtc = amountAfter(text, /P\.B\.T\.C\./i);
    const seniority = amountAfter(text, /SCATTI\s+ANZ/i);
    if ([remunerationFact, pbtc, seniority].some(value => value === null)) {
      matches.push({
        status: "manual-review",
        pageNumber: Number(page?.pageNumber) || null,
        reason: "Il riquadro G4 contiene etichette ma uno o più importi non sono leggibili."
      });
      continue;
    }
    matches.push({
      status: "extracted",
      pageNumber: Number(page?.pageNumber) || null,
      printedValues: {
        retribuzioneDiFatto: remunerationFact,
        pbtc: pbtc,
        scattiAnzianita: seniority
      },
      source: "g4-cedolino-ts-fixed-pay-header-v1"
    });
  }
  if (matches.length === 0) {
    return { status: "not-found", printedValues: null, reason: "Riquadro retribuzione di fatto / P.B.T.C. / scatti non trovato." };
  }
  if (matches.length !== 1 || matches[0].status !== "extracted") {
    return { status: "manual-review", printedValues: null, matches, reason: "Riquadro G4 ambiguo o presente in più pagine." };
  }
  return matches[0];
}
