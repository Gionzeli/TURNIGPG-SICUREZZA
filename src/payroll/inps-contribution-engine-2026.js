const EURO = value => Math.round((value + Number.EPSILON) * 100) / 100;

function requiredText(value, label) {
  const result = String(value ?? "").trim();
  if (!result) throw new TypeError(label + " obbligatorio");
  return result;
}

function nonNegative(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new TypeError(label + " deve essere un importo non negativo esplicito");
  }
  return number;
}

function validPercent(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 100) {
    throw new TypeError(label + " deve essere una percentuale esplicita tra 0 e 100");
  }
  return number;
}

function cappedPeriodBase({ base, cap, label }) {
  const amount = nonNegative(base, label + " imponibile");
  if (cap == null) return amount;
  if (typeof cap !== "object" || Array.isArray(cap)) {
    throw new TypeError(label + " massimale non valido");
  }
  const annualLimit = nonNegative(cap.annualLimit, label + " massimale annuo");
  const yearToDateBeforePeriod = nonNegative(
    cap.yearToDateBeforePeriod,
    label + " imponibile cumulato precedente"
  );
  const currentPeriodBase = nonNegative(
    cap.currentPeriodBase,
    label + " imponibile del periodo"
  );
  if (Math.abs(currentPeriodBase - amount) > 0.01) {
    throw new TypeError(label + " base del periodo diversa dalla base dichiarata");
  }
  const available = Math.max(0, annualLimit - yearToDateBeforePeriod);
  return Math.min(amount, available);
}

/**
 * Calculates only contribution amounts from explicit, reviewed payroll inputs.
 * It does not infer a CSC/CA rate, taxable contribution base, minimum wage,
 * annual ceiling eligibility, exemption, or the split between worker and
 * employer. Each component must be supplied from the applicable INPS position,
 * UNIEMENS calculation or verified official rule.
 */
export function calculateInpsContributionBreakdown2026({
  referenceDate,
  employerClassification,
  workerProfile,
  payrollPeriod,
  components,
  employerCredits = []
}) {
  const date = requiredText(referenceDate, "Data di riferimento");
  if (!/^2026-\d{2}-\d{2}$/.test(date)) {
    throw new TypeError("Il motore INPS 2026 accetta date dal 2026");
  }
  const classification = employerClassification ?? {};
  const csc = requiredText(classification.csc, "CSC aziendale");
  const ca = requiredText(classification.ca, "Codici CA (indicare 'nessuno' se non presenti)");
  const positionReference = requiredText(classification.positionReference, "Riferimento posizione INPS");
  if (classification.rulesVerified !== true) {
    throw new TypeError("Inquadramento INPS aziendale non verificato");
  }
  const worker = workerProfile ?? {};
  requiredText(worker.insuranceProfile, "Profilo assicurativo del lavoratore");
  requiredText(worker.contributionSeniorityProfile, "Anzianità contributiva rilevante");
  if (worker.rulesVerified !== true) {
    throw new TypeError("Profilo previdenziale del lavoratore non verificato");
  }
  const period = payrollPeriod ?? {};
  requiredText(period.startDate, "Inizio periodo paga");
  requiredText(period.endDate, "Fine periodo paga");
  const periodId = requiredText(period.id, "Identificativo periodo paga");
  if (!Array.isArray(components) || components.length === 0) {
    throw new TypeError("Servono le voci contributive INPS applicabili, anche con aliquota zero esplicita");
  }
  if (!Array.isArray(employerCredits)) {
    throw new TypeError("Le agevolazioni aziendali devono essere un array");
  }

  const seen = new Set();
  const rows = components.map((item, index) => {
    const code = requiredText(item?.code, "Codice contribuzione " + (index + 1));
    if (seen.has(code)) throw new TypeError("Voce contributiva duplicata: " + code);
    seen.add(code);
    const label = requiredText(item?.label, "Descrizione voce " + code);
    const source = requiredText(item?.source, "Fonte della voce " + code);
    if (item?.rulesVerified !== true) {
      throw new TypeError("Regola contributiva non verificata per " + code);
    }
    const validFrom = requiredText(item.validFrom, "Decorrenza della voce " + code);
    if (validFrom > date || (item.validTo && String(item.validTo) < date)) {
      throw new TypeError("La voce " + code + " non è valida alla data di riferimento");
    }
    const employeeBase = cappedPeriodBase({
      base: item.employeeBase,
      cap: item.employeeAnnualCap,
      label: "Quota lavoratore " + code
    });
    const employerBase = cappedPeriodBase({
      base: item.employerBase,
      cap: item.employerAnnualCap,
      label: "Quota azienda " + code
    });
    const employeeRatePercent = validPercent(item.employeeRatePercent, "Aliquota lavoratore " + code);
    const employerRatePercent = validPercent(item.employerRatePercent, "Aliquota azienda " + code);
    const employeeFixedAmount = nonNegative(item.employeeFixedAmount ?? 0, "Importo fisso lavoratore " + code);
    const employerFixedAmount = nonNegative(item.employerFixedAmount ?? 0, "Importo fisso azienda " + code);
    const employeeAmount = EURO(employeeBase * employeeRatePercent / 100 + employeeFixedAmount);
    const employerAmount = EURO(employerBase * employerRatePercent / 100 + employerFixedAmount);
    return {
      code,
      label,
      source,
      validFrom,
      validTo: item.validTo ?? null,
      employeeBase: EURO(employeeBase),
      employeeRatePercent,
      employeeAmount,
      employerBase: EURO(employerBase),
      employerRatePercent,
      employerAmount,
      employeeFixedAmount: EURO(employeeFixedAmount),
      employerFixedAmount: EURO(employerFixedAmount)
    };
  });

  let creditTotal = 0;
  const credits = employerCredits.map((item, index) => {
    const code = requiredText(item?.code, "Codice agevolazione aziendale " + (index + 1));
    const label = requiredText(item?.label, "Descrizione agevolazione " + code);
    const source = requiredText(item?.source, "Fonte agevolazione " + code);
    if (item?.rulesVerified !== true) {
      throw new TypeError("Agevolazione aziendale non verificata: " + code);
    }
    const amount = EURO(nonNegative(item.amount, "Importo agevolazione " + code));
    creditTotal += amount;
    return { code, label, amount, source };
  });

  const employeeTotal = EURO(rows.reduce((sum, item) => sum + item.employeeAmount, 0));
  const employerGrossTotal = EURO(rows.reduce((sum, item) => sum + item.employerAmount, 0));
  const employerNetTotal = EURO(Math.max(0, employerGrossTotal - creditTotal));
  return {
    taxYear: 2026,
    referenceDate: date,
    payrollPeriod: { ...period, id: periodId },
    employerClassification: { csc, ca, positionReference },
    workerProfile: {
      insuranceProfile: worker.insuranceProfile,
      contributionSeniorityProfile: worker.contributionSeniorityProfile
    },
    components: rows,
    employerCredits: credits,
    employeeContributionWithheld: employeeTotal,
    employerContributionsGross: employerGrossTotal,
    employerCreditsTotal: EURO(creditTotal),
    employerContributionsNet: employerNetTotal,
    combinedContributionsBeforeCredits: EURO(employeeTotal + employerGrossTotal),
    status: "calculated-from-explicit-verified-rates-and-bases",
    finalEmployerCost: null,
    note: "Calcolo delle sole voci contributive esplicitamente fornite. Non determina imponibile previdenziale, aliquote CSC/CA, minimali, massimali non dichiarati, esoneri, INAIL, TFR o costo complessivo del lavoro. Le agevolazioni riducono soltanto la quota aziendale e non la trattenuta del lavoratore."
  };
}
