const EURO = value => Math.round((value + Number.EPSILON) * 100) / 100;

function amount(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new TypeError(label + " deve essere un importo non negativo esplicito");
  }
  return number;
}

function textValue(value, label) {
  const result = String(value ?? "").trim();
  if (!result) throw new TypeError(label + " obbligatorio");
  return result;
}

const ALLOWED_COST_TYPES = new Set([
  "tfr_accrual",
  "tfr_revaluation",
  "inail",
  "thirteenth_accrual",
  "fourteenth_accrual",
  "supplementary_fund",
  "other_employer_cost"
]);

/**
 * Builds an employer-cost estimate from explicit, reviewed amounts.
 * It uses only the employer-side INPS total from the contribution engine;
 * employee INPS withheld from wages is never added to employer cost.
 * TFR, INAIL, additional monthly pay and funds must be supplied separately.
 */
export function calculateEmployerLaborCost2026({
  referenceDate,
  payrollPeriodId,
  grossPayrollAmount,
  grossPayrollScope,
  inpsContributionResult,
  employerCostItems,
  requiredEmployerCostTypes = ["tfr_accrual", "inail"],
  otherEmployerCredits = []
}) {
  const date = textValue(referenceDate, "Data di riferimento");
  if (!/^2026-\d{2}-\d{2}$/.test(date)) {
    throw new TypeError("Il calcolo costo lavoro 2026 accetta date dal 2026");
  }
  const periodId = textValue(payrollPeriodId, "Identificativo periodo paga");
  if (!/^2026-(0[1-9]|1[0-2])$/.test(periodId) || !date.startsWith(periodId)) {
    throw new TypeError("Il periodo paga deve corrispondere al mese della data di riferimento");
  }
  const gross = amount(grossPayrollAmount, "Retribuzione lorda");
  const scope = textValue(grossPayrollScope, "Perimetro della retribuzione lorda");
  if (!inpsContributionResult ||
      inpsContributionResult.taxYear !== 2026 ||
      inpsContributionResult.status !== "calculated-from-explicit-verified-rates-and-bases") {
    throw new TypeError("Risultato contributivo aziendale INPS 2026 non valido o non verificato");
  }
  if (inpsContributionResult.payrollPeriod?.id !== periodId) {
    throw new TypeError("Il periodo del calcolo INPS deve coincidere con il periodo del costo del lavoro");
  }
  const employerInps = amount(
    inpsContributionResult.employerContributionsNet,
    "Contributi INPS netti a carico azienda"
  );
  if (!Array.isArray(employerCostItems)) {
    throw new TypeError("Le altre componenti di costo aziendale devono essere esplicite");
  }
  if (!Array.isArray(otherEmployerCredits)) {
    throw new TypeError("Gli altri crediti aziendali devono essere un array");
  }

  const seen = new Set();
  const costs = employerCostItems.map((item, index) => {
    const code = textValue(item?.code, "Codice costo aziendale " + (index + 1));
    if (seen.has(code)) throw new TypeError("Componente costo duplicata: " + code);
    seen.add(code);
    const type = textValue(item?.type, "Tipo costo " + code);
    if (!ALLOWED_COST_TYPES.has(type)) {
      throw new TypeError("Tipo costo non riconosciuto per " + code);
    }
    const label = textValue(item?.label, "Descrizione costo " + code);
    const source = textValue(item?.source, "Fonte costo " + code);
    if (item?.rulesVerified !== true) {
      throw new TypeError("Componente costo non verificata: " + code);
    }
    return {
      code,
      type,
      label,
      amount: EURO(amount(item.amount, "Importo costo " + code)),
      source
    };
  });

  const inpsCreditCodes = new Set(
    (inpsContributionResult.employerCredits ?? []).map(item => String(item?.code ?? ""))
  );
  const creditCodes = new Set();
  const credits = otherEmployerCredits.map((item, index) => {
    const code = textValue(item?.code, "Codice credito aziendale " + (index + 1));
    if (creditCodes.has(code)) throw new TypeError("Credito aziendale duplicato: " + code);
    if (inpsCreditCodes.has(code)) {
      throw new TypeError("Credito già applicato nel calcolo INPS: " + code);
    }
    creditCodes.add(code);
    const label = textValue(item?.label, "Descrizione credito " + code);
    const source = textValue(item?.source, "Fonte credito " + code);
    if (item?.rulesVerified !== true) {
      throw new TypeError("Credito aziendale non verificato: " + code);
    }
    return {
      code,
      label,
      amount: EURO(amount(item.amount, "Importo credito " + code)),
      source
    };
  });

  if (!Array.isArray(requiredEmployerCostTypes) || requiredEmployerCostTypes.length === 0) {
    throw new TypeError("Le componenti obbligatorie del costo aziendale devono essere esplicite");
  }
  const requiredTypes = [...new Set(requiredEmployerCostTypes.map((type, index) => {
    const value = textValue(type, "Tipo costo obbligatorio " + (index + 1));
    if (!ALLOWED_COST_TYPES.has(value)) {
      throw new TypeError("Tipo costo obbligatorio non riconosciuto: " + value);
    }
    return value;
  }))];
  const presentTypes = new Set(costs.map(item => item.type));
  const missingRequiredCostTypes = requiredTypes.filter(type => !presentTypes.has(type));
  const otherCostsTotal = EURO(costs.reduce((sum, item) => sum + item.amount, 0));
  const otherCreditsTotal = EURO(credits.reduce((sum, item) => sum + item.amount, 0));
  const grossCost = EURO(gross + employerInps + otherCostsTotal);
  const netCost = EURO(Math.max(0, grossCost - otherCreditsTotal));
  return {
    taxYear: 2026,
    referenceDate: date,
    grossPayrollAmount: EURO(gross),
    grossPayrollScope: scope,
    employerInpsContributions: EURO(employerInps),
    employeeInpsWithheldExcludedFromEmployerCost: EURO(
      amount(inpsContributionResult.employeeContributionWithheld, "Contributi INPS trattenuti al lavoratore")
    ),
    inpsEmployerContributionsGross: EURO(
      amount(inpsContributionResult.employerContributionsGross, "Contributi INPS lordi a carico azienda")
    ),
    inpsEmployerCreditsApplied: EURO(
      amount(inpsContributionResult.employerCreditsTotal, "Agevolazioni INPS già applicate")
    ),
    payrollPeriodId: periodId,
    otherEmployerCosts: costs,
    otherEmployerCostsTotal: otherCostsTotal,
    otherEmployerCredits: credits,
    otherEmployerCreditsTotal: otherCreditsTotal,
    requiredEmployerCostTypes: requiredTypes,
    missingRequiredCostTypes,
    estimateCompleteness: missingRequiredCostTypes.length === 0 ? "complete-required-cost-items" : "incomplete-missing-required-cost-items",
    employerCostBeforeOtherCredits: grossCost,
    estimatedEmployerLaborCost: netCost,
    status: "estimated-from-explicit-verified-cost-items",
    note: "Stima costruita solo dagli importi forniti. Non calcola automaticamente imponibile lordo, INAIL, TFR, ratei di tredicesima/quattordicesima, fondi, agevolazioni o costo annuo. Il totale non è completo se mancano le componenti obbligatorie indicate. Verificare che ogni voce sia riferita allo stesso periodo e che la retribuzione lorda non includa già componenti conteggiate separatamente."
  };
}
