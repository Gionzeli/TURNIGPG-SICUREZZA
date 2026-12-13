import test from "node:test";
import assert from "node:assert/strict";
import {
  getMinisterialLaborCostBenchmark2026,
  compareEmployerCostToMinisterialBenchmark2026
} from "../../src/payroll/ministerial-labor-cost-benchmark-2026.js";

test("returns the official December 2026 hourly and annual benchmark for GPG level IV", () => {
  const day = getMinisterialLaborCostBenchmark2026({
    referenceDate: "2026-12-01",
    contractSection: "private-security",
    serviceType: "daytime",
    level: "IV"
  });
  const night = getMinisterialLaborCostBenchmark2026({
    referenceDate: "2026-12-31",
    contractSection: "private-security",
    serviceType: "nighttime",
    level: "IV"
  });
  const antirapina = getMinisterialLaborCostBenchmark2026({
    referenceDate: "2026-12-15",
    contractSection: "private-security",
    serviceType: "antirapina",
    level: "IV"
  });
  assert.equal(day.annualEmployerCostBenchmark, 33950.74);
  assert.equal(day.hourlyEmployerCostBenchmark, 21.52);
  assert.equal(day.annualWorkedHoursBenchmark, 1578);
  assert.equal(night.annualEmployerCostBenchmark, 35378.23);
  assert.equal(night.hourlyEmployerCostBenchmark, 22.42);
  assert.equal(antirapina.annualEmployerCostBenchmark, 34781.35);
  assert.equal(antirapina.hourlyEmployerCostBenchmark, 22.04);
});

test("accepts the app's numeric level 4 and maps it to Ministry level IV", () => {
  const result = getMinisterialLaborCostBenchmark2026({
    referenceDate: "2026-12-01",
    contractSection: "private-security",
    serviceType: "daytime",
    level: "4"
  });
  assert.equal(result.level, "IV");
  assert.equal(result.inputLevel, "4");
  assert.equal(result.hourlyEmployerCostBenchmark, 21.52);
});

test("returns the official December 2026 security-services benchmark for level D", () => {
  const result = getMinisterialLaborCostBenchmark2026({
    referenceDate: "2026-12-01",
    contractSection: "security-services",
    level: "D"
  });
  assert.equal(result.annualEmployerCostBenchmark, 27695.57);
  assert.equal(result.hourlyEmployerCostBenchmark, 17.27);
  assert.equal(result.annualWorkedHoursBenchmark, 1604);
  assert.equal(result.serviceType, "standard");
});

test("does not extrapolate the benchmark outside December 2026", () => {
  for (const referenceDate of ["2026-11-30", "2027-01-01", "invalid", "2026-12-1", "2026-12-32"]) {
    assert.throws(() => getMinisterialLaborCostBenchmark2026({
      referenceDate,
      contractSection: "private-security",
      serviceType: "daytime",
      level: "IV"
    }), /soltanto per dicembre 2026/);
  }
});

test("requires a supported contract section, service type and level", () => {
  assert.throws(() => getMinisterialLaborCostBenchmark2026({
    referenceDate: "2026-12-01",
    contractSection: "unknown",
    level: "IV"
  }), /Sezione contrattuale non supportata/);
  assert.throws(() => getMinisterialLaborCostBenchmark2026({
    referenceDate: "2026-12-01",
    contractSection: "private-security",
    serviceType: "unknown",
    level: "IV"
  }), /Servizio vigilanza non riconosciuto/);
  assert.throws(() => getMinisterialLaborCostBenchmark2026({
    referenceDate: "2026-12-01",
    contractSection: "private-security",
    serviceType: "daytime",
    level: "9"
  }), /Livello vigilanza non presente/);
  assert.throws(() => getMinisterialLaborCostBenchmark2026({
    referenceDate: "2026-12-01",
    contractSection: "security-services",
    serviceType: "nighttime",
    level: "D"
  }), /non distingue turni diurni\/notturni/);
});

test("compares actual employer cost per worked hour with the official benchmark", () => {
  const benchmark = getMinisterialLaborCostBenchmark2026({
    referenceDate: "2026-12-01",
    contractSection: "private-security",
    serviceType: "daytime",
    level: "IV"
  });
  const result = compareEmployerCostToMinisterialBenchmark2026({
    actualAnnualEmployerCost: 35000,
    actualAnnualWorkedHours: 1578,
    actualCostScope: "Costo aziendale annuo completo verificato, incluse voci di sicurezza",
    actualContractSection: "private-security",
    actualLevel: "4",
    actualServiceType: "daytime",
    actualReferenceDate: "2026-12-01",
    benchmark
  });
  assert.equal(result.actualHourlyCost, 22.18);
  assert.equal(result.benchmarkHourlyCost, 21.52);
  assert.equal(result.differencePerHour, 0.66);
  assert.equal(result.comparison, "above-national-average");
  assert.equal(result.status, "mathematical-comparison-not-legal-compliance-assessment");
});

test("rejects incomplete or invalid actual-cost comparison inputs", () => {
  const benchmark = getMinisterialLaborCostBenchmark2026({
    referenceDate: "2026-12-01",
    contractSection: "private-security",
    serviceType: "daytime",
    level: "IV"
  });
  assert.throws(() => compareEmployerCostToMinisterialBenchmark2026({
    actualAnnualEmployerCost: 1000,
    actualAnnualWorkedHours: 0,
    actualCostScope: "scope",
    actualContractSection: "private-security",
    actualLevel: "IV",
    actualServiceType: "daytime",
    actualReferenceDate: "2026-12-01",
    benchmark
  }), /Ore annue mediamente lavorate/);
  assert.throws(() => compareEmployerCostToMinisterialBenchmark2026({
    actualAnnualEmployerCost: 1000,
    actualAnnualWorkedHours: 1000,
    actualCostScope: "",
    actualContractSection: "private-security",
    actualLevel: "IV",
    actualServiceType: "daytime",
    actualReferenceDate: "2026-12-01",
    benchmark
  }), /Perimetro del costo effettivo/);
  assert.throws(() => compareEmployerCostToMinisterialBenchmark2026({
    actualAnnualEmployerCost: 1000,
    actualAnnualWorkedHours: 1000,
    actualCostScope: "scope",
    actualContractSection: "private-security",
    actualLevel: "IV",
    actualServiceType: "daytime",
    actualReferenceDate: "2026-12-01",
    benchmark: {}
  }), /Benchmark ministeriale 2026 non valido/);
});

test("rejects a comparison when the actual section, level, service or date differs", () => {
  const benchmark = getMinisterialLaborCostBenchmark2026({
    referenceDate: "2026-12-01",
    contractSection: "private-security",
    serviceType: "daytime",
    level: "IV"
  });
  const base = {
    actualAnnualEmployerCost: 35000,
    actualAnnualWorkedHours: 1578,
    actualCostScope: "Costo annuo verificato",
    actualContractSection: "private-security",
    actualLevel: "4",
    actualServiceType: "daytime",
    actualReferenceDate: "2026-12-01",
    benchmark
  };
  assert.doesNotThrow(() => compareEmployerCostToMinisterialBenchmark2026(base));
  assert.throws(() => compareEmployerCostToMinisterialBenchmark2026({
    ...base, actualContractSection: "security-services"
  }), /non coincidono/);
  assert.throws(() => compareEmployerCostToMinisterialBenchmark2026({
    ...base, actualLevel: "5"
  }), /non coincidono/);
  assert.throws(() => compareEmployerCostToMinisterialBenchmark2026({
    ...base, actualServiceType: "nighttime"
  }), /non coincidono/);
  assert.throws(() => compareEmployerCostToMinisterialBenchmark2026({
    ...base, actualReferenceDate: "2027-01-01"
  }), /giorno valido di dicembre 2026/);
  assert.throws(() => compareEmployerCostToMinisterialBenchmark2026({
    ...base, actualReferenceDate: "2026-12-32"
  }), /giorno valido di dicembre 2026/);
});
