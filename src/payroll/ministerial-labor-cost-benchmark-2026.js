const SOURCE = "Ministero del Lavoro e delle Politiche Sociali, D.D. n. 50/2024, tabelle costo medio orario con decorrenza dicembre 2026, https://www.lavoro.gov.it/temi-e-priorita-rapporti-di-lavoro-e-relazioni-industriali/focus/decreto-direttoriale-n.-50-dell8";

const PRIVATE_LEVELS = ["VI", "V", "IV", "IV ex IVS", "III", "III ex IIIS", "II", "I", "I ex IS", "Q"];

const PRIVATE_SECURITY = {
  daytime: {
    annualCost: [30225.10, 32349.36, 33950.74, 35466.47, 37912.80, 39720.03, 42446.36, 45368.83, 47811.55, 52827.69],
    hourlyCost: [19.15, 20.50, 21.52, 22.48, 24.03, 25.17, 26.90, 28.75, 30.30, 33.48],
    annualWorkedHours: 1578
  },
  nighttime: {
    annualCost: [31652.24, 33776.87, 35378.23, 36893.96, 39340.29, 41147.53, 43873.87, 46796.31, 49239.04, 54255.17],
    hourlyCost: [20.06, 21.40, 22.42, 23.38, 24.93, 26.08, 27.80, 29.66, 31.20, 34.38],
    annualWorkedHours: 1578
  },
  antirapina: {
    annualCost: [31055.51, 33179.97, 34781.35, 36297.06, 38743.39, 40550.64, 43276.97, 46199.42, 48642.15, 53658.28],
    hourlyCost: [19.68, 21.03, 22.04, 23.00, 24.55, 25.70, 27.43, 29.28, 30.83, 34.00],
    annualWorkedHours: 1578
  }
};

const SECURITY_SERVICES_LEVELS = ["E", "D", "C", "B", "A"];
const SECURITY_SERVICES = {
  annualCost: [25552.87, 27695.57, 32384.29, 38353.99, 42115.22],
  hourlyCost: [15.93, 17.27, 20.19, 23.91, 26.26],
  annualWorkedHours: 1604
};

function requiredText(value, label) {
  const result = String(value ?? "").trim();
  if (!result) throw new TypeError(label + " obbligatorio");
  return result;
}

function normalizeLevel(section, value) {
  const input = requiredText(value, "Livello contrattuale");
  if (section === "private-security") {
    const aliases = { "1": "I", "2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI" };
    return aliases[input] ?? input;
  }
  return input;
}

/**
 * Official national Ministry of Labour average-cost benchmark for December
 * 2026. This is not an individual employer's actual cost and is not a payroll
 * calculation. The decree itself allows variations for benefits, company
 * management, second-level agreements and safety obligations.
 */
export function getMinisterialLaborCostBenchmark2026({
  referenceDate,
  contractSection,
  serviceType = null,
  level
}) {
  const date = requiredText(referenceDate, "Data di riferimento del benchmark");
  if (!/^2026-12-(0[1-9]|[12][0-9]|3[01])$/.test(date)) {
    throw new TypeError("Il benchmark ministeriale disponibile è valido soltanto per dicembre 2026");
  }
  const section = requiredText(contractSection, "Sezione contrattuale");
  const gradeInput = requiredText(level, "Livello contrattuale");
  const grade = normalizeLevel(section, gradeInput);
  let table;
  let index;

  if (section === "private-security") {
    if (!Object.hasOwn(PRIVATE_SECURITY, serviceType)) {
      throw new TypeError("Servizio vigilanza non riconosciuto: usare daytime, nighttime o antirapina");
    }
    index = PRIVATE_LEVELS.indexOf(grade);
    if (index < 0) throw new TypeError("Livello vigilanza non presente nella tabella ministeriale: " + grade);
    table = PRIVATE_SECURITY[serviceType];
  } else if (section === "security-services") {
    if (serviceType !== null && serviceType !== "standard") {
      throw new TypeError("Per i servizi di sicurezza il benchmark ministeriale non distingue turni diurni/notturni");
    }
    index = SECURITY_SERVICES_LEVELS.indexOf(grade);
    if (index < 0) throw new TypeError("Livello servizi di sicurezza non presente nella tabella ministeriale: " + grade);
    table = SECURITY_SERVICES;
  } else {
    throw new TypeError("Sezione contrattuale non supportata dal benchmark ministeriale");
  }

  return {
    taxYear: 2026,
    effectiveFrom: "2026-12-01",
    effectiveTo: "2026-12-31",
    referenceDate: date,
    contractSection: section,
    serviceType: section === "security-services" ? "standard" : serviceType,
    level: grade,
    inputLevel: gradeInput,
    annualEmployerCostBenchmark: table.annualCost[index],
    hourlyEmployerCostBenchmark: table.hourlyCost[index],
    annualWorkedHoursBenchmark: table.annualWorkedHours,
    currency: "EUR",
    source: SOURCE,
    status: "official-national-average-cost-benchmark-not-individual-cost",
    note: "Valore medio nazionale ministeriale, non preventivo né costo effettivo della singola impresa. Può variare per agevolazioni, PAT/tasso INAIL, inquadramento contributivo, accordi di secondo livello, organizzazione aziendale e obblighi di sicurezza. Per confronto usare il costo effettivo per ora mediamente lavorata e verificare che il perimetro delle voci sia omogeneo."
  };
}

/**
 * Compares a fully scoped actual employer-cost/hour with the official hourly
 * benchmark. It reports a mathematical difference only, never a compliance
 * judgment or a finding that a tender/labour cost is lawful or unlawful.
 */
export function compareEmployerCostToMinisterialBenchmark2026({
  actualAnnualEmployerCost,
  actualAnnualWorkedHours,
  actualCostScope,
  actualContractSection,
  actualLevel,
  actualServiceType,
  actualReferenceDate,
  benchmark
}) {
  const cost = Number(actualAnnualEmployerCost);
  const hours = Number(actualAnnualWorkedHours);
  if (!Number.isFinite(cost) || cost < 0) {
    throw new TypeError("Costo aziendale effettivo annuo non valido");
  }
  if (!Number.isFinite(hours) || hours <= 0) {
    throw new TypeError("Ore annue mediamente lavorate effettive devono essere positive");
  }
  const scope = requiredText(actualCostScope, "Perimetro del costo effettivo");
  const actualSection = requiredText(actualContractSection, "Sezione contrattuale del costo effettivo");
  const actualGrade = normalizeLevel(actualSection, actualLevel);
  const actualService = requiredText(actualServiceType, "Tipologia di servizio del costo effettivo");
  const actualDate = requiredText(actualReferenceDate, "Data di riferimento del costo effettivo");
  if (!/^2026-12-(0[1-9]|[12][0-9]|3[01])$/.test(actualDate)) {
    throw new TypeError("La data del costo effettivo deve essere un giorno valido di dicembre 2026");
  }
  if (!benchmark || benchmark.taxYear !== 2026 ||
      benchmark.status !== "official-national-average-cost-benchmark-not-individual-cost" ||
      !Number.isFinite(benchmark.hourlyEmployerCostBenchmark) ||
      !Number.isFinite(benchmark.annualWorkedHoursBenchmark)) {
    throw new TypeError("Benchmark ministeriale 2026 non valido");
  }
  if (actualSection !== benchmark.contractSection ||
      actualGrade !== benchmark.level ||
      actualService !== benchmark.serviceType ||
      actualDate < benchmark.effectiveFrom ||
      actualDate > benchmark.effectiveTo) {
    throw new TypeError("Profilo, servizio o decorrenza del costo effettivo non coincidono con il benchmark ministeriale");
  }
  const actualHourlyCost = Math.round((cost / hours + Number.EPSILON) * 100) / 100;
  const differencePerHour = Math.round((actualHourlyCost - benchmark.hourlyEmployerCostBenchmark + Number.EPSILON) * 100) / 100;
  const differencePercent = benchmark.hourlyEmployerCostBenchmark === 0
    ? null
    : Math.round((differencePerHour / benchmark.hourlyEmployerCostBenchmark * 100 + Number.EPSILON) * 100) / 100;
  return {
    actualAnnualEmployerCost: Math.round((cost + Number.EPSILON) * 100) / 100,
    actualAnnualWorkedHours: hours,
    actualCostScope: scope,
    actualContractSection: actualSection,
    actualLevel: actualGrade,
    actualServiceType: actualService,
    actualReferenceDate: actualDate,
    actualHourlyCost,
    benchmarkHourlyCost: benchmark.hourlyEmployerCostBenchmark,
    differencePerHour,
    differencePercent,
    comparison: differencePerHour > 0 ? "above-national-average" : differencePerHour < 0 ? "below-national-average" : "equal-to-national-average",
    status: "mathematical-comparison-not-legal-compliance-assessment",
    note: "Il confronto non certifica conformità contrattuale o congruità di un'offerta. Le basi devono avere lo stesso perimetro: retribuzione, ratei, contributi aziendali, TFR, INAIL, fondi, costi di sicurezza e ore effettivamente lavorate. Il benchmark ministeriale è nazionale e medio."
  };
}
