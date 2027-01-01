/* Fascicolo fiscale locale: modello puro, senza regole fiscali o accesso di rete. */
const YEAR_MIN = 2000;
const YEAR_MAX = 2100;
export function validateTaxYear(value) {
  const year = Number(value);
  if (!Number.isInteger(year) || year < YEAR_MIN || year > YEAR_MAX) throw new TypeError("Seleziona un anno d'imposta valido.");
  return year;
}
export function createTaxCase(taxYear, idFactory = defaultId, now = new Date().toISOString()) {
  const year = validateTaxYear(taxYear);
  return {
    id: String(idFactory()),
    taxYear: year,
    declarationYear: year + 1,
    workflowVersion: 1,
    createdAt: now,
    updatedAt: now,
    status: "in_progress",
    annualRulesStatus: "unavailable",
    annualRulesNote: "Le regole e i modelli ufficiali per questa annualità non sono ancora stati verificati."
  };
}
export function normalizeTaxCase(value) {
  if (!value || typeof value !== "object") return null;
  try {
    const year = validateTaxYear(value.taxYear);
    if (typeof value.id !== "string" || !value.id || value.id.length > 100) return null;
    return {
      id: value.id,
      profileId: typeof value.profileId === "string" && value.profileId ? value.profileId : "personal-default",
      taxYear: year,
      declarationYear: year + 1,
      workflowVersion: 1,
      createdAt: typeof value.createdAt === "string" ? value.createdAt : "",
      updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : "",
      status: ["in_progress","review_needed","ready_for_official_check","archived"].includes(value.status) ? value.status : "in_progress",
      annualRulesStatus: "unavailable",
      annualRulesNote: "Nessuna regola fiscale è attivata finché le fonti ufficiali dell'annualità non sono verificate."
    };
  } catch (_) { return null; }
}
function defaultId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "case-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}
