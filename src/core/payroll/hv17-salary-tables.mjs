/**
 * HV17 monthly base-pay tables transcribed from the 16 Feb 2024 agreement's
 * scheduled increases and the Ministry of Labour DD 50/2024 cost tables.
 * Amounts are gross monthly amounts, full-time. Keep section and effective date explicit.
 * Scatti are per single triennial step; the employee's actual count must be supplied.
 */
import { makeSalaryComponent } from "./salary-reference.mjs";

export const HV17_GPG_BASE_PAY = Object.freeze([
  { effectiveFrom: "2025-12-01", values: { Q: 2222.60, "1": 1914.03, "2": 1788.95, "3": 1591.31, "4": 1418.88, "5": 1346.73, "6": 1246.73 } },
  { effectiveFrom: "2026-04-01", values: { Q: 2319.03, "1": 1992.60, "2": 1860.38, "3": 1651.31, "4": 1468.88, "5": 1393.87, "6": 1293.87 } },
  { effectiveFrom: "2026-12-01", values: { Q: 2434.74, "1": 2086.89, "2": 1946.09, "3": 1723.31, "4": 1528.88, "5": 1450.44, "6": 1350.44 } }
]);

export const HV17_SECURITY_BASE_PAY = Object.freeze([
  { effectiveFrom: "2025-07-01", values: { A: 1930.09, B: 1756.33, C: 1478.29, D: 1235.00, E: 1142.14 } },
  { effectiveFrom: "2025-12-01", values: { A: 1973.87, B: 1796.12, C: 1511.71, D: 1262.86, E: 1170.00 } },
  { effectiveFrom: "2026-04-01", values: { A: 2003.05, B: 1822.65, C: 1534.00, D: 1281.43, E: 1188.57 } },
  { effectiveFrom: "2026-12-01", values: { A: 2032.24, B: 1849.18, C: 1556.29, D: 1300.00, E: 1207.14 } }
]);

// Servizi fiduciari / portierato: tabella autonoma FISASCAT, non una deduzione
// dalla mansione. I valori sono riportati separatamente dalla sezione Sicurezza.
export const HV17_FIDUCIARY_BASE_PAY = Object.freeze([
  { effectiveFrom: "2025-07-01", values: { A: 1930.09, B: 1756.33, C: 1478.29, D: 1235.00, E: 1142.14 } },
  { effectiveFrom: "2025-12-01", values: { A: 1973.87, B: 1796.12, C: 1511.71, D: 1262.86, E: 1170.00 } },
  { effectiveFrom: "2026-04-01", values: { A: 2003.05, B: 1822.65, C: 1534.00, D: 1281.43, E: 1188.57 } },
  { effectiveFrom: "2026-12-01", values: { A: 2032.24, B: 1849.18, C: 1556.29, D: 1300.00, E: 1207.14 } }
]);

export const HV17_GPG_SINGLE_SENIORITY_STEP = Object.freeze({
  Q: 31.30, "1": 26.12, "2": 23.83, "3": 22.46, "4": 21.13, "5": 20.52, "6": 19.66
});

// Servizi di Sicurezza: sei scatti triennali; livello E escluso.
// E.D.R. aggiuntivo di 30 euro condizionato ai versamenti al fondo sanitario.
export const HV17_SECURITY_SINGLE_SENIORITY_STEP = Object.freeze({
  A: 21.00, B: 19.00, C: 17.00, D: 15.00
});

const SOURCES = Object.freeze({
  agreement: "https://fisascatcislromaelazio.it/contratti/vigilanza-privata",
  fiduciary: "https://fisascatcislromaelazio.it/contratti/servizi-fiduciari/tabelle",
  ministry: "https://www.lavoro.gov.it/temi-e-priorita-rapporti-di-lavoro-e-relazioni-industriali/focus/decreto-direttoriale-n.-50-dell8"
});

function latestRow(rows, date) {
  return rows.filter(row => row.effectiveFrom <= date).sort((a,b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] || null;
}

/**
 * Return dated, source-verified salary components for an HV17 profile.
 * senioritySteps is optional and is never guessed from level or service duration.
 */
export function getHv17SalaryComponents({ section, level, date, senioritySteps = null, fasivContributionStatus = "unknown" } = {}) {
  if (!["gpg", "security", "portierato"].includes(section)) throw new TypeError("section must be gpg, security or portierato");
  if (!String(level || "").trim()) throw new TypeError("level is required");
  const dateValue = String(date || "");
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(dateValue) ? new Date(dateValue + "T00:00:00.000Z") : null;
  if (!parsedDate || Number.isNaN(parsedDate.valueOf()) || parsedDate.toISOString().slice(0, 10) !== dateValue) throw new TypeError("date must be a real YYYY-MM-DD date");
  // Portierato / servizi fiduciari usa la propria tabella FISASCAT,
  // applicata soltanto quando il profilo seleziona esplicitamente tale sezione.
  const rows = section === "gpg" ? HV17_GPG_BASE_PAY
    : section === "security" ? HV17_SECURITY_BASE_PAY
    : section === "portierato" ? HV17_FIDUCIARY_BASE_PAY : [];
  const row = latestRow(rows, date);
  const values = row?.values || {};
  const components = [];
  if (Number.isFinite(values[String(level)])) {
    const made = makeSalaryComponent({
      id: "HV17-" + section.toUpperCase() + "-" + level + "-BASE-" + row.effectiveFrom,
      ccnl: "HV17", section, level: String(level), code: "base_pay",
      amount: values[String(level)], status: "source_verified",
      sourceType: "collective_agreement", effectiveFrom: row.effectiveFrom,
      evidence: "Minimo mensile conglobato HV17, livello " + level + ", decorrenza " + row.effectiveFrom + ". Accordo 16/02/2024; riscontro tabella FISASCAT e DD Ministero Lavoro 50/2024. " + (section === "portierato" ? SOURCES.fiduciary : SOURCES.agreement) + " | " + SOURCES.ministry
    });
    if (!made.errors.length) components.push(made.component);
  }
  const stepTable = section === "gpg" ? HV17_GPG_SINGLE_SENIORITY_STEP
    : ["security", "portierato"].includes(section) ? HV17_SECURITY_SINGLE_SENIORITY_STEP : {};
  if (Number.isInteger(senioritySteps) && senioritySteps >= 0 && senioritySteps <= 6 &&
      Number.isFinite(stepTable[String(level)])) {
    const perStep = stepTable[String(level)];
    const made = makeSalaryComponent({
      id: "HV17-" + section.toUpperCase() + "-" + level + "-SCATTI-" + senioritySteps + "-2026",
      ccnl: "HV17", section, level: String(level), code: "seniority_step",
      amount: Number((perStep * senioritySteps).toFixed(2)), status: "source_verified",
      sourceType: "collective_agreement", effectiveFrom: section === "gpg" ? "2014-02-01" : "2024-01-01",
      evidence: "Valore unitario scatto triennale livello " + level + ": EUR " + perStep.toFixed(2) +
        "; " + senioritySteps + " scatti dichiarati nel profilo (massimo 6). " + (section === "gpg" ? SOURCES.agreement : SOURCES.fiduciary)
    });
    if (!made.errors.length) components.push(made.component);
  } else if (Number.isFinite(stepTable[String(level)])) {
    const made = makeSalaryComponent({
      id: "HV17-" + section.toUpperCase() + "-" + level + "-SCATTI-PENDING",
      ccnl: "HV17", section, level: String(level), code: "seniority_step",
      amount: null, status: "pending_verification",
      sourceType: null, effectiveFrom: section === "gpg" ? "2014-02-01" : "2024-01-01",
      evidence: "Numero di scatti non confermato nel profilo: non viene dedotto dall'anzianità di servizio."
    });
    if (!made.errors.length) components.push(made.component);
  }

  if (["gpg", "security", "portierato"].includes(section) && Number.isFinite(values[String(level)])) {
    const validFasiv = [true, false, "unknown"].includes(fasivContributionStatus);
    if (!validFasiv) throw new TypeError("fasivContributionStatus must be true, false or unknown");
    const edrPending = fasivContributionStatus === "unknown";
    const edrAmount = fasivContributionStatus === false ? 30 : 0;
    const made = makeSalaryComponent({
      id: "HV17-" + section.toUpperCase() + "-EDR-FASIV-" + date,
      ccnl: "HV17", section, level: String(level), code: "fixed_allowance",
      amount: edrPending ? null : edrAmount,
      status: edrPending ? "pending_verification" : "source_verified",
      sourceType: edrPending ? null : "collective_agreement",
      effectiveFrom: "2024-01-01",
      evidence: edrPending
        ? "E.D.R. aggiuntivo di EUR 30/mese condizionato alla regolarità dei versamenti al Fondo di assistenza sanitaria integrativa; stato aziendale non verificato."
        : (fasivContributionStatus
          ? "E.D.R. aggiuntivo non dovuto: versamenti al Fondo di assistenza sanitaria integrativa dichiarati regolari."
          : "E.D.R. aggiuntivo di EUR 30/mese: versamenti al Fondo di assistenza sanitaria integrativa dichiarati non regolari.")
    });
    if (!made.errors.length) components.push(made.component);
  }
  return components;
}

export const HV17_SALARY_SOURCES = SOURCES;
