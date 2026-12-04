import { normalizePayrollResult } from "./local-payroll-contract.js";
import { normalizeShiftResults } from "./local-shift-contract.js";

// Confine l'instradamento a domini indipendenti. OCR e sorgenti restano a monte;
// un parser non può alterare l'output dell'altro.
export function createLocalDocumentPipeline({ parsePayroll, parseShifts }) {
  if (typeof parsePayroll !== "function" || typeof parseShifts !== "function") {
    throw new TypeError("Parser di dominio non configurati.");
  }
  return Object.freeze({
    extract(kind, text, fields, aliases) {
      if (kind === "payroll") return normalizePayrollResult(parsePayroll(String(text || ""), fields, aliases));
      if (kind === "shifts") return normalizeShiftResults(parseShifts(String(text || "")));
      throw new TypeError("Tipo documento non supportato.");
    }
  });
}
