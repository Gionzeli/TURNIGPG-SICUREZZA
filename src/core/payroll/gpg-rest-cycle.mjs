/**
 * Classificazione dei giorni secondo le causali esplicite del PDF aziendale.
 * Non deduce smonto/compensativo dalla sequenza dei turni: la causale del
 * documento dell'azienda resta la fonte primaria, indipendentemente dal datore.
 */
const ISO = /^\d{4}-\d{2}-\d{2}$/;
function validDate(value) {
  if (!ISO.test(String(value || ""))) return false;
  const d = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}

export function classifyGpgRestDays(shifts = []) {
  if (!Array.isArray(shifts)) throw new TypeError("shifts must be an array");
  return shifts.map(shift => {
    if (!shift || !validDate(shift.date)) return { ...shift };
    const type = String(shift.type || "").trim().toLowerCase();
    // Un ruolo esplicito già assegnato dal parser al testo del PDF ha precedenza.
    if (["explicit_pdf", "user_confirmed"].includes(shift.cycle_basis) && shift.rest_role) {
      return { ...shift, rest_worked: Boolean(shift.rest_worked || type.endsWith("_lavorato")) };
    }
    if (type === "riposo") {
      // La causale generica non prova da sola che si tratti del riposo settimanale.
      // La dicitura originale resta in type/sourceCausale; il ruolo resta neutro.
      return { ...shift, rest_role: "rest_unspecified", rest_worked: false, cycle_basis: "explicit_pdf" };
    }
    if (type === "riposo_compensativo") {
      return { ...shift, rest_role: "compensatory_rest", rest_worked: false, cycle_basis: "explicit_pdf" };
    }
    if (type === "smonto") {
      return { ...shift, rest_role: "smonto", rest_worked: false, cycle_basis: "explicit_pdf" };
    }
    if (type === "riposo_lavorato") {
      return { ...shift, rest_role: "weekly_rest", rest_worked: true, cycle_basis: "explicit_pdf" };
    }
    if (type === "riposo_compensativo_lavorato") {
      return { ...shift, rest_role: "compensatory_rest", rest_worked: true, cycle_basis: "explicit_pdf" };
    }
    // Turni, ferie, permessi, richieste e causali non mappate restano
    // esattamente come riportati dal documento; nessuna inferenza di ciclo.
    return { ...shift };
  });
}
