/* Modello puro dei documenti fiscali: nessuna lettura del contenuto e nessuna rete. */
export const TAX_DOCUMENT_TYPES = Object.freeze([
  { id: "cu", label: "Certificazione Unica (CU)" },
  { id: "payroll", label: "Cedolino / documento di lavoro" },
  { id: "pension", label: "Certificazione pensione o prestazione" },
  { id: "self_employment", label: "Fattura / compenso / attività autonoma" },
  { id: "property", label: "Immobile / terreno / locazione" },
  { id: "financial", label: "Banca / investimenti / intermediario" },
  { id: "expense", label: "Ricevuta / spesa / onere" },
  { id: "payment", label: "F24 / pagamento / versamento" },
  { id: "foreign", label: "Documento relativo all’estero" },
  { id: "other", label: "Altro documento" }
]);
export const TAX_DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const EXTENSION_MIME = Object.freeze({ pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" });
export function validateTaxDocumentInput(file) {
  if (!file || typeof file.size !== "number" || file.size <= 0) throw new TypeError("Il file è vuoto o non valido.");
  if (file.size > TAX_DOCUMENT_MAX_BYTES) throw new RangeError("Il file supera il limite di 25 MB.");
  const name = String(file.name || "documento").trim();
  const ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
  const expected = EXTENSION_MIME[ext];
  if (!expected || (file.type && ALLOWED_MIME.has(file.type) && file.type !== expected)) {
    throw new TypeError("Formato non supportato. Seleziona un PDF, JPG, PNG o WebP.");
  }
  if (file.type && !ALLOWED_MIME.has(file.type) && file.type !== "application/octet-stream") {
    throw new TypeError("Formato non supportato. Seleziona un PDF, JPG, PNG o WebP.");
  }
  return { name: name.slice(0, 180), mimeType: expected, size: file.size };
}
export function validateTaxDocumentMetadata(value) {
  if (!value || typeof value !== "object") throw new TypeError("Dati del documento non validi.");
  const type = TAX_DOCUMENT_TYPES.some(item => item.id === value.documentType) ? value.documentType : "";
  if (!type) throw new TypeError("Scegli il tipo di documento.");
  const year = Number(value.taxYear);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new TypeError("Annualità del documento non valida.");
  const documentDate = value.documentDate ? String(value.documentDate) : "";
  if (documentDate) {
    const parsedDate = new Date(documentDate + "T00:00:00.000Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(documentDate) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0,10) !== documentDate) throw new TypeError("La data deve essere valida.");
  }
  return {
    documentType: type,
    taxYear: year,
    issuer: String(value.issuer || "").trim().slice(0, 140),
    documentDate,
    linkedIncomeSourceId: value.linkedIncomeSourceId ? String(value.linkedIncomeSourceId).slice(0, 120) : null,
    supersedesDocumentId: value.supersedesDocumentId ? String(value.supersedesDocumentId).slice(0, 120) : null
  };
}
export function normalizeTaxDocument(value) {
  if (!value || typeof value !== "object" || typeof value.id !== "string" || !value.id || typeof value.caseId !== "string" || !value.caseId) return null;
  try {
    const metadata = validateTaxDocumentMetadata(value);
    const size = Number(value.size);
    if (!Number.isSafeInteger(size) || size <= 0 || size > TAX_DOCUMENT_MAX_BYTES) return null;
    if (typeof value.checksum !== "string" || !/^[a-f0-9]{64}$/.test(value.checksum)) return null;
    const mimeType = ALLOWED_MIME.has(value.mimeType) ? value.mimeType : "";
    if (!mimeType) return null;
    return {
      id: value.id, caseId: value.caseId, familyId: typeof value.familyId === "string" && value.familyId ? value.familyId : value.id,
      ...metadata, originalFileName: String(value.originalFileName || "documento").slice(0,180),
      mimeType, size, checksum: value.checksum, importedAt: String(value.importedAt || ""),
      status: value.supersedesDocumentId ? "versione_sostitutiva" : "archiviato"
    };
  } catch (_) { return null; }
}
export function createTaxDocumentRecord({ caseId, fileInfo, metadata, checksum, id, familyId, importedAt = new Date().toISOString() }) {
  if (typeof caseId !== "string" || !caseId) throw new TypeError("Apri prima un fascicolo fiscale.");
  if (!/^[a-f0-9]{64}$/.test(String(checksum || ""))) throw new TypeError("Impossibile verificare l’impronta del file su questo dispositivo.");
  const clean = validateTaxDocumentMetadata(metadata);
  return normalizeTaxDocument({
    id: String(id), caseId, familyId: familyId || id, ...clean,
    originalFileName: fileInfo.name, mimeType: fileInfo.mimeType, size: fileInfo.size,
    checksum, importedAt
  });
}
