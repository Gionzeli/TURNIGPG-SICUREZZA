/**
 * Compare verified contractual expectations with amounts actually read from a payslip.
 * Only dated source_verified expectations are eligible. Observed/user-entered values
 * are never treated as legal entitlements. Missing or ambiguous matches stay visible.
 */
const euroCents = value => {
  if (Number.isSafeInteger(value)) return value;
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value * 100);
  if (typeof value !== "string") return null;
  let s = value.trim().replace(/[€\\s]/g, "");
  if (!s) return null;
  if (/^-?\\d{1,3}(\\.\\d{3})*,\\d{1,2}$/.test(s)) s = s.replace(/\\./g, "").replace(",", ".");
  else if (/^-?\\d+,\\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else if (!/^-?\\d+(\\.\\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
const euros = cents => cents == null ? null : Number((cents / 100).toFixed(2));
const norm = value => String(value || "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function applicable(item, { ccnl, section, level, date }) {
  return item && item.status === "source_verified" &&
    (!item.ccnl || item.ccnl === ccnl) &&
    (!item.section || item.section === section) &&
    (!item.level || String(item.level) === String(level)) &&
    (!item.effectiveFrom || item.effectiveFrom <= date) &&
    (!item.effectiveTo || item.effectiveTo >= date) &&
    Number.isSafeInteger(item.amountCents) && item.amountCents >= 0;
}

/**
 * expectedItems: [{code,label,amountCents,status,ccnl,section,level,effectiveFrom,effectiveTo,evidence}]
 * paidLines: adapter lines with {code,label,competence,withholding}.
 */
export function compareExpectedPayrollItems({
  expectedItems = [], paidLines = [], profile = {}, competenceDate, toleranceCents = 1
} = {}) {
  if (!Array.isArray(expectedItems) || !Array.isArray(paidLines)) throw new TypeError("expectedItems and paidLines must be arrays");
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(competenceDate || ""))) throw new TypeError("competenceDate must be YYYY-MM-DD");
  const eligible = expectedItems.filter(item => applicable(item, {
    ccnl: profile.ccnl || "HV17", section: profile.section, level: profile.level, date: competenceDate
  }));
  const used = new Set();
  const items = eligible.map((expected, index) => {
    const code = norm(expected.code);
    const label = norm(expected.label);
    let matches = paidLines.map((line, i) => ({ line, i })).filter(({line}) =>
      code && norm(line.code) === code
    );
    if (!matches.length && label) matches = paidLines.map((line, i) => ({line, i})).filter(({line}) => norm(line.label) === label);
    matches = matches.filter(({i}) => !used.has(i));
    if (matches.length > 1) return {
      id: expected.id || "expected-" + (index + 1), code: expected.code, label: expected.label,
      expected: euros(expected.amountCents), paid: null, difference: null,
      status: "ambiguous_paid_lines", evidence: expected.evidence || "",
      matchedLines: matches.map(({line}) => line.label)
    };
    if (!matches.length) return {
      id: expected.id || "expected-" + (index + 1), code: expected.code, label: expected.label,
      expected: euros(expected.amountCents), paid: null, difference: null,
      status: "missing_from_payslip", evidence: expected.evidence || "", matchedLines: []
    };
    const {line, i} = matches[0]; used.add(i);
    const paidCents = euroCents(line.competence);
    if (paidCents === null) return {
      id: expected.id || "expected-" + (index + 1), code: expected.code, label: expected.label,
      expected: euros(expected.amountCents), paid: null, difference: null,
      status: "paid_amount_unreadable", evidence: expected.evidence || "", matchedLines: [line.label]
    };
    const delta = paidCents - expected.amountCents;
    return {
      id: expected.id || "expected-" + (index + 1), code: expected.code, label: expected.label,
      expected: euros(expected.amountCents), paid: euros(paidCents), difference: euros(delta),
      status: Math.abs(delta) <= Math.max(0, Number(toleranceCents) || 0) ? "matched" : "amount_difference",
      evidence: expected.evidence || "", matchedLines: [line.label]
    };
  });
  const unverifiedPaidLines = paidLines.map((line, i) => ({line, i}))
    .filter(({i}) => !used.has(i))
    .map(({line}) => ({code: line.code || "", label: line.label || "", competence: euroCents(line.competence) == null ? null : euros(euroCents(line.competence)), withholding: euroCents(line.withholding) == null ? null : euros(euroCents(line.withholding))}));
  const status = !items.length ? "no_verified_expectations"
    : items.some(item => ["amount_difference", "missing_from_payslip", "ambiguous_paid_lines", "paid_amount_unreadable"].includes(item.status)) ? "attention"
    : "matched";
  return {
    schema: "turnigpg.expected-vs-paid.v1",
    status,
    comparedCount: items.length,
    matchedCount: items.filter(item => item.status === "matched").length,
    items,
    unverifiedPaidLines,
    note: "Sono confrontate solo competenze con importo e fonte contrattuale verificati per profilo e data. Le altre voci restano da verificare; nessun importo viene stimato."
  };
}
