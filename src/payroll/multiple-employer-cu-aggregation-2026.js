const MONEY_FIELDS = Object.freeze([
  "employmentIncome",
  "otherTaxableIncome",
  "grossIrpef",
  "withheldIrpef",
  "withheldRegionalAddizionale",
  "withheldMunicipalAddizionale",
  "withheldEmployeeSocialContribution",
  "withheldSubstituteTaxes",
  "treatmentIntegrativoPaid"
]);

const EURO = cents => cents / 100;

function toCents(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new TypeError(label + " non valido: inserire un importo esplicito, anche zero");
  }
  return Math.round((number + Number.EPSILON) * 100);
}

function parseDate(value, label) {
  if (typeof value !== "string" || !/^2026-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError(label + " deve essere una data ISO 2026 (YYYY-MM-DD)");
  }
  const date = new Date(value + "T00:00:00.000Z");
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new TypeError(label + " non valida");
  }
  return date;
}

function inclusiveDays(start, end) {
  return Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
}

function unionEmploymentDays(periods) {
  const sorted = periods
    .map(period => ({
      start: parseDate(period.start, "Inizio rapporto"),
      end: parseDate(period.end, "Fine rapporto")
    }))
    .map(period => {
      if (period.end < period.start) throw new TypeError("Intervallo di lavoro invertito");
      return period;
    })
    .sort((a, b) => a.start - b.start || a.end - b.end);

  let total = 0;
  let currentStart = null;
  let currentEnd = null;
  for (const period of sorted) {
    if (currentStart === null) {
      currentStart = period.start;
      currentEnd = period.end;
    } else if (period.start.getTime() <= currentEnd.getTime() + 86400000) {
      if (period.end > currentEnd) currentEnd = period.end;
    } else {
      total += inclusiveDays(currentStart, currentEnd);
      currentStart = period.start;
      currentEnd = period.end;
    }
  }
  if (currentStart !== null) total += inclusiveDays(currentStart, currentEnd);
  return total;
}

/**
 * Aggregates explicitly mapped 2026 CU data from multiple withholding agents.
 *
 * A "period" certificate contains only its own employment period. An
 * "annual-final" certificate contains the annual consolidated amounts for
 * that withholding agent and must list the period certificate IDs it replaces.
 * Replaced certificates are excluded from monetary totals to avoid double
 * counting. Employment days are calculated as the union of active periods,
 * so concurrent jobs do not duplicate the day count used for prorated reliefs.
 *
 * This module does not interpret CU boxes, infer tax bases, determine legal
 * eligibility, or calculate tax. Every amount must be mapped and confirmed
 * upstream. Missing amounts are errors; zero must be explicit.
 */
export function aggregateMultipleEmployerCertificates2026({ certificates }) {
  if (!Array.isArray(certificates) || certificates.length === 0) {
    throw new TypeError("Inserire almeno una CU");
  }

  const byId = new Map();
  for (const certificate of certificates) {
    if (!certificate || typeof certificate.id !== "string" || !certificate.id.trim()) {
      throw new TypeError("Ogni CU deve avere un identificativo univoco");
    }
    if (byId.has(certificate.id)) throw new TypeError("Identificativo CU duplicato: " + certificate.id);
    if (typeof certificate.withholdingAgentId !== "string" || !certificate.withholdingAgentId.trim()) {
      throw new TypeError("Sostituto d'imposta obbligatorio per la CU " + certificate.id);
    }
    if (!["period", "annual-final"].includes(certificate.kind)) {
      throw new TypeError("Tipo CU non valido per " + certificate.id);
    }
    if (!Array.isArray(certificate.employmentPeriods)) {
      throw new TypeError("Periodi di lavoro obbligatori per la CU " + certificate.id);
    }
    if (!Array.isArray(certificate.supersedes ?? [])) {
      throw new TypeError("Elenco CU sostituite non valido");
    }
    byId.set(certificate.id, certificate);
  }

  const supersededIds = new Set();
  for (const certificate of certificates) {
    const supersedes = certificate.supersedes ?? [];
    if (certificate.kind === "period" && supersedes.length > 0) {
      throw new TypeError("Una CU periodica non può sostituire altre CU");
    }
    if (certificate.kind === "annual-final" && supersedes.length === 0) {
      throw new TypeError("La CU conguagliata deve indicare le CU periodiche sostituite");
    }
    for (const replacedId of supersedes) {
      const replaced = byId.get(replacedId);
      if (!replaced) throw new TypeError("CU sostituita non trovata: " + replacedId);
      if (replaced.withholdingAgentId !== certificate.withholdingAgentId) {
        throw new TypeError("Una CU può sostituire soltanto CU dello stesso sostituto d'imposta");
      }
      if (replaced.kind !== "period") {
        throw new TypeError("La CU annuale può sostituire soltanto CU periodiche");
      }
      if (supersededIds.has(replacedId)) {
        throw new TypeError("La stessa CU periodica è sostituita da più CU annuali: " + replacedId);
      }
      supersededIds.add(replacedId);
    }
  }

  const active = certificates.filter(certificate => !supersededIds.has(certificate.id));
  const finalByAgent = new Map();
  for (const certificate of active) {
    if (certificate.kind !== "annual-final") continue;
    if (finalByAgent.has(certificate.withholdingAgentId)) {
      throw new TypeError("Più CU annuali attive per lo stesso sostituto d'imposta: verifica necessaria");
    }
    finalByAgent.set(certificate.withholdingAgentId, certificate.id);
  }
  for (const certificate of active) {
    if (certificate.kind === "period" && finalByAgent.has(certificate.withholdingAgentId)) {
      throw new TypeError(
        "CU periodica non inclusa nell'elenco delle CU sostituite dalla CU annuale: verifica necessaria"
      );
    }
  }

  const totalsInCents = Object.fromEntries(MONEY_FIELDS.map(field => [field, 0]));
  const employmentPeriods = [];
  const includedCertificateIds = [];
  for (const certificate of active) {
    if (!certificate.amounts || typeof certificate.amounts !== "object") {
      throw new TypeError("Importi CU mancanti per " + certificate.id);
    }
    for (const field of MONEY_FIELDS) {
      if (!Object.prototype.hasOwnProperty.call(certificate.amounts, field)) {
        throw new TypeError("Importo " + field + " mancante nella CU " + certificate.id);
      }
      totalsInCents[field] += toCents(certificate.amounts[field], field + " nella CU " + certificate.id);
    }
    for (const period of certificate.employmentPeriods) {
      employmentPeriods.push({
        start: period.start,
        end: period.end,
        certificateId: certificate.id,
        withholdingAgentId: certificate.withholdingAgentId
      });
    }
    includedCertificateIds.push(certificate.id);
  }

  const employmentDays = unionEmploymentDays(employmentPeriods);
  if (employmentDays > 365) throw new TypeError("I giorni di lavoro distinti superano il massimo annuale 2026");

  const amounts = Object.fromEntries(MONEY_FIELDS.map(field => [field, EURO(totalsInCents[field])]));
  return {
    taxYear: 2026,
    includedCertificateIds,
    excludedSupersededCertificateIds: [...supersededIds],
    certificateCount: includedCertificateIds.length,
    employmentPeriods,
    distinctEmploymentDays: employmentDays,
    amounts,
    totalEmploymentAndOtherTaxableIncome: EURO(
      totalsInCents.employmentIncome + totalsInCents.otherTaxableIncome
    ),
    status: "aggregated-explicit-cu-values-review-required",
    legalEligibilityDetermined: false,
    taxCalculated: false,
    note: "Somma di importi esplicitamente mappati dalle CU attive. Le CU periodiche sostituite da una CU annuale conguagliata sono escluse. I giorni sono l'unione degli intervalli, senza duplicare rapporti contemporanei. Verificare che ogni CU sia stata classificata correttamente e che gli importi siano annuali o di periodo secondo il tipo dichiarato."
  };
}

export const MULTIPLE_EMPLOYER_CU_2026_MONEY_FIELDS = MONEY_FIELDS;
