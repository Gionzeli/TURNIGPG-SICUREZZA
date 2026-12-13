const EURO = value => Math.round((value + Number.EPSILON) * 100) / 100;

function money(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new TypeError(label + " deve essere un importo non negativo esplicito");
  }
  return number;
}

const MONTHS = Array.from({ length: 12 }, (_, index) =>
  "2026-" + String(index + 1).padStart(2, "0")
);

/**
 * Aggregates monthly, independently reviewed employer-cost calculations into
 * a 2026 year-to-date or full-year summary. It never recalculates rates,
 * contribution bases, TFR or INAIL: it only sums validated monthly results.
 *
 * The INPS employer credit is already included in employerContributionsNet.
 * It is reported for audit but is NOT subtracted again. Other employer credits
 * are separate and are applied once through estimatedEmployerLaborCost.
 */
export function aggregateAnnualEmployerLaborCost2026({ monthlyResults }) {
  if (!Array.isArray(monthlyResults) || monthlyResults.length === 0) {
    throw new TypeError("Servono almeno un risultato mensile del costo del lavoro");
  }

  const seenPeriods = new Set();
  const scopes = new Set();
  const missingCostComponents = [];
  const totals = {
    grossPayrollAmount: 0,
    employerInpsContributionsGross: 0,
    inpsEmployerCreditsApplied: 0,
    employerInpsContributionsNet: 0,
    employeeInpsWithheldExcludedFromEmployerCost: 0,
    otherEmployerCostsTotal: 0,
    otherEmployerCreditsTotal: 0,
    employerCostBeforeOtherCredits: 0,
    estimatedEmployerLaborCost: 0
  };
  const costsByType = new Map();
  const creditsByCode = new Map();

  for (const [index, result] of monthlyResults.entries()) {
    if (!result || result.taxYear !== 2026 ||
        result.status !== "estimated-from-explicit-verified-cost-items") {
      throw new TypeError("Risultato costo lavoro mensile 2026 non valido alla posizione " + index);
    }
    const periodId = String(result.payrollPeriodId ?? "");
    if (!MONTHS.includes(periodId) || !String(result.referenceDate ?? "").startsWith(periodId)) {
      throw new TypeError("Periodo mensile non valido o data non corrispondente: " + periodId);
    }
    if (seenPeriods.has(periodId)) {
      throw new TypeError("Periodo mensile duplicato: " + periodId);
    }
    seenPeriods.add(periodId);
    scopes.add(String(result.grossPayrollScope ?? ""));
    if (!Array.isArray(result.otherEmployerCosts) || !Array.isArray(result.otherEmployerCredits)) {
      throw new TypeError("Dettaglio costi e crediti mensili mancante: " + periodId);
    }
    if (!Array.isArray(result.requiredEmployerCostTypes) ||
        !Array.isArray(result.missingRequiredCostTypes) ||
        !["complete-required-cost-items", "incomplete-missing-required-cost-items"].includes(result.estimateCompleteness)) {
      throw new TypeError("Stato di completezza delle componenti mensili mancante: " + periodId);
    }
    const calculatedMissing = result.requiredEmployerCostTypes.filter(type =>
      !result.otherEmployerCosts?.some(item => item?.type === type)
    );
    if (JSON.stringify([...calculatedMissing].sort()) !== JSON.stringify([...result.missingRequiredCostTypes].sort())) {
      throw new TypeError("Elenco delle componenti mancanti non coerente: " + periodId);
    }
    if (result.missingRequiredCostTypes.length > 0) {
      missingCostComponents.push({
        payrollPeriodId: periodId,
        missingTypes: [...result.missingRequiredCostTypes]
      });
    }

    const fields = {
      grossPayrollAmount: "Retribuzione lorda",
      employerInpsContributions: "Contributi INPS netti azienda",
      inpsEmployerContributionsGross: "Contributi INPS lordi azienda",
      inpsEmployerCreditsApplied: "Agevolazioni INPS applicate",
      employeeInpsWithheldExcludedFromEmployerCost: "Contributi lavoratore esclusi",
      otherEmployerCostsTotal: "Altri costi aziendali",
      otherEmployerCreditsTotal: "Altri crediti aziendali",
      employerCostBeforeOtherCredits: "Costo aziendale prima degli altri crediti",
      estimatedEmployerLaborCost: "Costo aziendale stimato"
    };
    for (const [field, label] of Object.entries(fields)) {
      const value = money(result[field], label + " " + periodId);
      const target = field === "employerInpsContributions"
        ? "employerInpsContributionsNet"
        : field === "inpsEmployerContributionsGross"
          ? "employerInpsContributionsGross"
          : field;
      totals[target] += value;
    }

    if (!Array.isArray(result.otherEmployerCosts) ||
        !Array.isArray(result.otherEmployerCredits)) {
      throw new TypeError("Dettaglio costi e crediti mensili mancante: " + periodId);
    }
    const detailCosts = result.otherEmployerCosts.reduce(
      (sum, item) => sum + money(item?.amount, "Dettaglio costo " + periodId), 0
    );
    const detailCredits = result.otherEmployerCredits.reduce(
      (sum, item) => sum + money(item?.amount, "Dettaglio credito " + periodId), 0
    );
    const expectedInpsNet = EURO(Math.max(
      0,
      result.inpsEmployerContributionsGross - result.inpsEmployerCreditsApplied
    ));
    const expectedBeforeCredits = EURO(
      result.grossPayrollAmount + result.employerInpsContributions + detailCosts
    );
    const expectedAfterCredits = EURO(
      Math.max(0, expectedBeforeCredits - detailCredits)
    );
    if (Math.abs(EURO(detailCosts) - result.otherEmployerCostsTotal) > 0.01 ||
        Math.abs(EURO(detailCredits) - result.otherEmployerCreditsTotal) > 0.01 ||
        Math.abs(expectedInpsNet - result.employerInpsContributions) > 0.01 ||
        Math.abs(expectedBeforeCredits - result.employerCostBeforeOtherCredits) > 0.01 ||
        Math.abs(expectedAfterCredits - result.estimatedEmployerLaborCost) > 0.01) {
      throw new TypeError("Totali mensili non coerenti: verificare somme, agevolazioni e possibili duplicati nel periodo " + periodId);
    }
    for (const item of result.otherEmployerCosts) {
      const type = String(item?.type ?? "");
      const code = String(item?.code ?? "");
      if (!type || !code) throw new TypeError("Voce di costo senza tipo o codice: " + periodId);
      const amount = money(item.amount, "Voce " + code + " " + periodId);
      const key = type + "::" + code;
      const previous = costsByType.get(key) ?? { type, code, label: item.label, amount: 0 };
      previous.amount += amount;
      costsByType.set(key, previous);
    }
    for (const item of result.otherEmployerCredits) {
      const code = String(item?.code ?? "");
      if (!code) throw new TypeError("Credito aziendale senza codice: " + periodId);
      const amount = money(item.amount, "Credito " + code + " " + periodId);
      const previous = creditsByCode.get(code) ?? { code, label: item.label, amount: 0 };
      previous.amount += amount;
      creditsByCode.set(code, previous);
    }
  }

  const periods = [...seenPeriods].sort();
  const missingMonths = MONTHS.filter(month => !seenPeriods.has(month));
  const scopeConsistent = scopes.size === 1 && !scopes.has("");
  if (!scopeConsistent) {
    throw new TypeError("Il perimetro della retribuzione lorda deve essere identico in tutti i mesi aggregati");
  }

  for (const key of Object.keys(totals)) totals[key] = EURO(totals[key]);
  const calendarYearComplete = missingMonths.length === 0;
  const costComponentsComplete = missingCostComponents.length === 0;
  const completeYear = calendarYearComplete && costComponentsComplete;
  return {
    taxYear: 2026,
    periodsIncluded: periods,
    periodsCount: periods.length,
    missingMonths,
    completeYear,
    calendarYearComplete,
    costComponentsComplete,
    missingCostComponents,
    grossPayrollScope: [...scopes][0],
    totals,
    otherEmployerCostsByType: [...costsByType.values()].map(item => ({ ...item, amount: EURO(item.amount) })),
    otherEmployerCreditsByCode: [...creditsByCode.values()].map(item => ({ ...item, amount: EURO(item.amount) })),
    status: completeYear ? "complete-year-employer-cost-estimate" : calendarYearComplete ? "incomplete-year-cost-components-missing" : "partial-year-employer-cost-estimate",
    note: "Aggregazione aritmetica dei periodi forniti. Le agevolazioni INPS sono già incluse nei contributi aziendali netti e sono mostrate solo a fini di controllo; non vengono sottratte di nuovo. Il risultato è completo solo se sono presenti tutti i 12 mesi e tutte le componenti obbligatorie richieste per ogni mese. Verificare che ogni periodo sia stato chiuso e che le voci non siano già incluse nella retribuzione lorda."
  };
}
