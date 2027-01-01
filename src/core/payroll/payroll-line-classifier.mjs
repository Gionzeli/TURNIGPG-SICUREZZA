/**
 * Conservative classification of payslip line labels.
 * This describes what a printed label appears to refer to; it never creates
 * contractual entitlement, rates, amounts, or legal conclusions.
 */
const normalize = value => String(value || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const RULES = [
  ["worked_compensatory_rest", /riposo compensativo lavorato|compensativo lavorato/],
  ["worked_weekly_rest", /riposo settimanale lavorato|riposi settimanali lavorati/],
  ["worked_rest_unspecified", /riposo lavorato|riposi lavorati/],
  ["rest_not_enjoyed_unspecified", /riposo n g|riposo non goduto|riposi non goduti/],
  ["overtime", /straordinari|straordinario|ore extra/],
  ["night_work", /notturn[oa]|maggiorazione notte|lavoro notturno|ind lav nott/],
  ["sunday_work", /domenical[ei]|ind lav domenic|lavoro domenicale/],
  ["holiday_work", /festiv[oa]|lavoro festivo/],
  ["law_104_leave", /legge 104|permessi? 104|art 33/],
  ["parental_leave", /congedo parentale/],
  ["family_care_leave_151", /congedo straordinario|art 42/],
  ["family_serious_leave_unpaid", /gravi motivi familiari|congedo familiare non retribuito/],
  ["family_serious_leave_unspecified", /congedo familiare/],
  ["family_event_leave_paid", /permess[oi].*(lutto|grave infermita)|lutto|grave infermita/],
  ["union_leave_unpaid", /permess[oi] sindacal[ei].*non retribuit|non retribuit.*permess[oi] sindacal[ei]/],
  ["union_leave_paid", /permess[oi] sindacal[ei].*retribuit|retribuit.*permess[oi] sindacal[ei]/],
  ["union_leave_unspecified", /permess[oi] sindacal[ei]/],
  ["union_assembly_paid", /assemblea sindacal[ei]/],
  ["leave", /ferie|permess[oi]|\brol\b|ex festivita|banca ore/],
  ["sickness", /malattia|carenza malattia|integrazione malattia/],
  ["smonto", /smonto/],
  ["weekly_rest_not_worked", /riposo settimanale|riposo non lavorato/],
  ["compensatory_rest_not_worked", /riposo compensativo|compensativo non lavorato/],
  ["meal_voucher", /buon[oi] pasto|ticket restaurant|ticket pasto/],
  ["prior_month_rounding_adjustment", /arrotondamento mese precedente|arrotond mese pr/],
  ["figurative_contribution", /contributo coasco\s*\(?fig\.?\)?/],
  ["seniority_step", /scatt[oi] anzianita|anzianita/],
  ["salary_assignment", /cessione (del )?quinto|cessione salari|trattenuta quinto|delega(?:zione)? di pagamento|pignoramento/],
  ["base_pay", /paga base|minimo tabellare|minimo contrattuale/],
  ["social_contribution", /inps|contribut[oi] previdenzial|contributi sociali/],
  ["income_tax", /irpef|imposta sul reddito/],
  ["regional_tax", /addizionale regionale/],
  ["municipal_tax", /addizionale comunale/],
  ["provincial_tax", /addizionale provinciale/]
];

export function classifyPayrollLine(line = {}) {
  const label = String(line.label || "");
  const normalizedLabel = normalize(label);
  if (!normalizedLabel) return { category: "unclassified", confidence: "none", basis: "Etichetta assente." };
  const match = RULES.find(([, pattern]) => pattern.test(normalizedLabel));
  if (match) {
    const leaveType = match[0] === "law_104_leave" ? "law_104"
      : match[0] === "parental_leave" ? "parental"
      : match[0] === "family_care_leave_151" ? "family_care_151"
      : match[0] === "family_serious_leave_unpaid" ? "family_serious_unpaid"
      : match[0] === "family_event_leave_paid" ? "family_event_paid"
      : match[0] === "union_leave_unpaid" ? "union_unpaid"
      : match[0] === "union_leave_paid" ? "union_paid"
      : match[0] === "union_leave_unspecified" ? "union_unspecified"
      : match[0] === "union_assembly_paid" ? "union_assembly"
      : /ferie/.test(normalizedLabel) ? "vacation"
      : /permess[oi]|\\brol\\b|ex festivita|banca ore/.test(normalizedLabel) ? "paid_leave" : null
    return { category: match[0], ...(leaveType ? { leaveType } : {}), confidence: "label_match", basis: "Classificazione lessicale dell'etichetta originale; non prova la spettanza." };
  }
  return { category: "unclassified", confidence: "none", basis: "Etichetta non riconosciuta automaticamente; revisione manuale necessaria." };
}

export function analyzePayrollLines(lines = []) {
  if (!Array.isArray(lines)) throw new TypeError("lines must be an array");
  const analyzed = lines.map((line, index) => ({
    id: line.id || `line-${index + 1}`,
    code: line.code || "",
    label: line.label || "",
    competence: line.competence ?? null,
    withholding: line.withholding ?? null,
    quantity: line.quantity ?? line.hours_days ?? line.ore_giorni ?? null,
    unit: line.unit ?? line.unit_of_measure ?? null,
    base: line.base ?? line.calculation_base ?? null,
    rate: line.rate ?? line.aliquota ?? null,
    period: line.period ?? null,
    year_to_date: line.year_to_date ?? line.progressive ?? null,
    accrued_quantity: line.accrued_quantity ?? line.accrued ?? line.maturato ?? null,
    used_quantity: line.used_quantity ?? line.used ?? line.goduto ?? null,
    opening_balance: line.opening_balance ?? line.initial_balance ?? line.residue_previous ?? null,
    closing_balance: line.closing_balance ?? line.residual ?? line.residuo ?? line.balance ?? null,
    balance_unit: line.balance_unit ?? line.unit ?? line.unit_of_measure ?? null,
    source_page: line.source_page ?? line.page ?? null,
    source_line: line.source_line ?? line.line_number ?? null,
    original_text: line.original_text ?? line.raw_text ?? line.text ?? "",
    ...classifyPayrollLine(line)
  }));
  const counts = analyzed.reduce((result, line) => {
    result[line.category] = (result[line.category] || 0) + 1;
    return result;
  }, {});
  return {
    schema: "turnigpg.payroll-line-analysis.v1",
    lines: analyzed,
    counts,
    unclassifiedCount: analyzed.filter(line => line.category === "unclassified").length,
    note: "La categoria descrive soltanto il testo letto. Non determina aliquote, ore, importi dovuti o maggiorazioni; le righe non riconosciute restano visibili."
  };
}
