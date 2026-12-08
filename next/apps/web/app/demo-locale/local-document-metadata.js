const MONTHS = {
  gennaio: "01", febbraio: "02", marzo: "03", aprile: "04", maggio: "05", giugno: "06",
  luglio: "07", agosto: "08", settembre: "09", ottobre: "10", novembre: "11", dicembre: "12"
};

function normalizeName(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toUpperCase().replace(/[^A-Z ]/g, " ").replace(/\s+/g, " ").trim();
}

export function extractLocalDocumentMetadata(pages, documentType) {
  const fullText = pages.map(page => String(page.text ?? "")).join("\n");
  let employeeKey = null;
  let periodKey = null;

  if (documentType === "shift_roster") {
    const employee = /\bDipendente\s*:\s*[A-Z0-9]+\s*-\s*([A-ZÀ-ÖØ-Þ' ]{4,}?)(?=\s{2,}|\bBARI\b|\n|$)/i.exec(fullText);
    if (employee) employeeKey = normalizeName(employee[1]);
    const period = /\b(?:dal|periodo\s+dal)\s+(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})\s+(?:al|fino\s+al)\s+(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})\b/i.exec(fullText);
    if (period) {
      const startMonth = period[2].padStart(2, "0");
      const endMonth = period[5].padStart(2, "0");
      if (period[3] === period[6] && startMonth === endMonth) periodKey = period[3] + "-" + startMonth;
    }
  } else {
    const employee = /\b\d{7,}\s+([A-ZÀ-ÖØ-Þ][A-ZÀ-ÖØ-Þ' -]{2,}?)(?=\s{2,}|\s+[A-Z0-9]{11,}\b|\n|$)/i.exec(fullText);
    if (employee) employeeKey = normalizeName(employee[1]);
    const month = /(?:periodo\s+di\s+riferimento|periodo\s+di\s+retribuzione|t\.costo)\s*:?\s*(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\s+(20\d{2})/i.exec(fullText);
    if (month) periodKey = month[2] + "-" + MONTHS[month[1].toLocaleLowerCase("it")];
  }
  return { employeeKey, periodKey };
}
