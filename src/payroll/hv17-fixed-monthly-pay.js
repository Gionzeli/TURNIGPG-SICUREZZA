import { getHv17Rules } from "./hv17-contract-rules.js";

function validDate(value) {
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(String(value ?? ""));
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function completedThreeYearPeriods(startValue, asOfValue) {
  if (!validDate(startValue) || !validDate(asOfValue) || startValue > asOfValue) {
    throw new TypeError("Date di anzianità o decorrenza non valide");
  }
  const [sy, sm, sd] = startValue.split("-").map(Number);
  const [ey, em, ed] = asOfValue.split("-").map(Number);
  let years = ey - sy;
  if (em < sm || (em === sm && ed < sd)) years -= 1;
  return Math.max(0, Math.floor(years / 3));
}

/**
 * Calculates only fixed contractual monthly components from an explicitly
 * validated HV17 profile. It does not estimate variable premiums, deductions,
 * tax, net pay, or individual/company agreements.
 */
export function calculateHv17FixedMonthlyPay({ profile, asOfDate, tolerance = 0.02 }) {
  if (!profile || typeof profile !== "object") throw new TypeError("Profilo HV17 obbligatorio");
  if (!validDate(asOfDate)) throw new TypeError("Data di calcolo non valida");
  if (profile.effectiveDate > asOfDate) {
    throw new TypeError("La decorrenza del profilo è successiva alla data di calcolo");
  }
  const rules = getHv17Rules(profile.section);
  const level = String(profile.level ?? "").toUpperCase();
  if (!rules.levels.includes(level)) throw new TypeError("Livello HV17 non valido");
  const ratio = profile.employmentType === "part-time" ? Number(profile.partTimeRatio) : 1;
  if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 1) throw new TypeError("Percentuale part-time non valida");
  const minimumFullTime = rules.monthlyMinimums[level];
  if (!Number.isFinite(minimumFullTime)) throw new TypeError("Minimo tabellare non disponibile");
  const periods = completedThreeYearPeriods(profile.seniorityStartDate, asOfDate);
  const maxSteps = 6;
  const applicableSteps = Math.min(periods, maxSteps);
  const stepFullTime = rules.seniorityStepAmounts[level] ?? 0;
  const minimum = Math.round(minimumFullTime * ratio * 100) / 100;
  const seniority = Math.round(stepFullTime * applicableSteps * ratio * 100) / 100;
  let edr = 0;
  let edrStatus = "not-applicable";
  if (profile.section === "security-services") {
    if (profile.edrStatus === "not-funded") {
      edr = Math.round((rules.edrMonthly ?? 0) * ratio * 100) / 100;
      edrStatus = "included";
    } else if (profile.edrStatus === "fund-paid") {
      edrStatus = "excluded-fund-condition";
    } else {
      edrStatus = "manual-review";
    }
  }
  const total = edrStatus === "manual-review" ? null : Math.round((minimum + seniority + edr) * 100) / 100;
  const readerValues = profile.readerValues ?? {};
  const compare = key => {
    const actual = readerValues[key];
    if (actual === null || actual === undefined || !Number.isFinite(Number(actual))) {
      return { status: "not-present", expected: key === "paga_base" ? minimum : key === "scatti" ? seniority : edr, actual: null, difference: null };
    }
    const expected = key === "paga_base" ? minimum : key === "scatti" ? seniority : edr;
    const difference = Math.round((Number(actual) - expected) * 100) / 100;
    return {
      status: Math.abs(difference) <= tolerance ? "match" : "difference-review",
      expected,
      actual: Number(actual),
      difference
    };
  };
  const comparisons = {
    pagaBase: compare("paga_base"),
    scatti: compare("scatti")
  };
  if (profile.section === "security-services") comparisons.edr = compare("edr");
  const warnings = [];
  if (profile.section === "security-services" && edrStatus === "manual-review") {
    warnings.push("E.D.R. non incluso: verificare la condizione del Fondo sanitario.");
  }
  if (periods > maxSteps) warnings.push("Raggiunto il limite massimo di sei scatti: verificare eventuali accordi individuali o anzianità convenzionali.");
  warnings.push("Confronto limitato alle componenti fisse tabellari: superminimi, assorbimenti, assenze, indennità, maggiorazioni e arretrati non sono inclusi.");
  return {
    ccnl: "HV17",
    section: profile.section,
    level,
    asOfDate,
    partTimeRatio: ratio,
    monthlyMinimum: minimum,
    seniorityPeriods: periods,
    applicableSenioritySteps: applicableSteps,
    seniorityStepAmount: Math.round(stepFullTime * ratio * 100) / 100,
    seniorityTotal: seniority,
    edrAmount: edrStatus === "manual-review" ? null : edr,
    edrStatus,
    fixedMonthlyGross: total,
    monthlyPayments: 14,
    annualFixedGross: total === null ? null : Math.round(total * 14 * 100) / 100,
    comparisons,
    warnings,
    netPayCalculated: false,
    premiumsCalculated: false
  };
}
