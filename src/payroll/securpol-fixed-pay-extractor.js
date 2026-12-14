function parseItalianMoney(value) {
  const parsed = Number(String(value).replace(/\./g, "").replace(",", "."));
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : null;
}

/**
 * Reads only the paired fixed-pay header used by the sampled Securpol
 * Zucchetti layout. It requires the two column labels and exactly two amounts
 * before the next section marker; ambiguous layouts are returned for review.
 */
export function extractSecurpolFixedPayFromPages(pages) {
  if (!Array.isArray(pages)) throw new TypeError("Pagine cedolino non valide");
  const matches = [];
  for (const page of pages) {
    const text = String(page?.text ?? "");
    const marker = /Paga\s+base[\s\S]{0,120}?Scatti/i.exec(text);
    if (!marker) continue;
    const start = marker.index;
    const nextSection = /PROSSIMO\s*SCATTO|VOCI\s*VARIABILI/i.exec(text.slice(start + marker[0].length));
    const end = nextSection
      ? start + marker[0].length + nextSection.index
      : Math.min(text.length, start + 700);
    const block = text.slice(start, end);
    const values = [...block.matchAll(/(?<![\d])(?:\d{1,3}(?:\.\d{3})*|\d+),\d{2,5}(?![\d])/g)]
      .map(item => item[0]);
    if (values.length !== 2) {
      matches.push({
        status: "manual-review",
        pageNumber: Number(page?.pageNumber) || null,
        reason: "Il riquadro paga base/scatti non contiene esattamente due importi leggibili.",
        candidateCount: values.length
      });
      continue;
    }
    const pagaBase = parseItalianMoney(values[0]);
    const scatti = parseItalianMoney(values[1]);
    if (pagaBase === null || scatti === null) {
      matches.push({
        status: "manual-review",
        pageNumber: Number(page?.pageNumber) || null,
        reason: "Uno o entrambi gli importi del riquadro non sono validi."
      });
      continue;
    }
    matches.push({
      status: "extracted",
      pageNumber: Number(page?.pageNumber) || null,
      readerValues: { paga_base: pagaBase, scatti },
      source: "securpol-zucchetti-fixed-pay-header-v1",
      sourceExcerpt: block.slice(0, 700)
    });
  }

  if (matches.length === 0) {
    return {
      status: "not-found",
      readerValues: null,
      reason: "Riquadro paga base/scatti Securpol non trovato nelle pagine fornite."
    };
  }
  if (matches.some(match => match.status !== "extracted")) {
    return {
      status: "manual-review",
      readerValues: null,
      matches,
      reason: "Uno o più riquadri paga base/scatti sono incompleti o ambigui."
    };
  }
  const uniqueValues = new Set(matches.map(match =>
    `${match.readerValues.paga_base.toFixed(2)}|${match.readerValues.scatti.toFixed(2)}`
  ));
  if (uniqueValues.size !== 1) {
    return {
      status: "manual-review",
      readerValues: null,
      matches,
      reason: "I riquadri paga base/scatti ripetuti riportano importi discordanti."
    };
  }
  return {
    ...matches[0],
    pageNumbers: matches.map(match => match.pageNumber).filter(Number.isInteger),
    repeatedIdenticalHeader: matches.length > 1,
    source: "securpol-zucchetti-fixed-pay-header-v1"
  };
}
