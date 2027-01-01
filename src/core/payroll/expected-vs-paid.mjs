/**
 * Compare dated verified expectations and explicitly user-confirmed benefits with payslip lines.
 * User-confirmed benefits are reconciled as configured amounts, never represented as
 * contractual/legal entitlements. Missing or ambiguous matches stay visible.
 */
const euroCents = value => {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value * 100);
  if (typeof value !== "string") return null;
  let s = value.trim().replace(/[€\s]/g, "");
  if (!s) return null;
  if (/^-?\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
const euros = cents => cents == null ? null : Number((cents / 100).toFixed(2));
const norm = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function applicable(item, { ccnl, section, level, date }) {
  const eligibleStatus = item?.status === "source_verified" ||
    (item?.status === "user_confirmed" && item?.domain === "benefit");
  return item && eligibleStatus &&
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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(competenceDate || ""))) throw new TypeError("competenceDate must be YYYY-MM-DD");
  const eligible = expectedItems.filter(item => applicable(item, {
    ccnl: profile.ccnl || "HV17", section: profile.section, level: profile.level, date: competenceDate
  }));
  const used = new Set();
  const items = eligible.map((expected, index) => {
    const code = norm(expected.code);
    const label = norm(expected.label);
    const acceptedCodes = [expected.code, ...(Array.isArray(expected.matchCodes) ? expected.matchCodes : [])]
      .map(norm).filter(Boolean);
    let matches = paidLines.map((line, i) => ({ line, i })).filter(({line}) =>
      acceptedCodes.includes(norm(line.code))
    );
    if (!matches.length && label) matches = paidLines.map((line, i) => ({line, i})).filter(({line}) => norm(line.label) === label);
    if (!matches.length && Array.isArray(expected.matchLabelIncludes)) {
      const needles = expected.matchLabelIncludes.map(norm).filter(Boolean);
      matches = paidLines.map((line, i) => ({line, i})).filter(({line}) => {
        const candidate = norm([line.label, line.original_text].filter(Boolean).join(" "));
        return needles.some(needle => candidate.includes(needle));
      });
    }
    matches = matches.filter(({i}) => !used.has(i));
    if (matches.length > 1) return {
      id: expected.id || "expected-" + (index + 1), code: expected.code, label: expected.label,
      expected: euros(expected.amountCents), paid: null, difference: null,
      status: "ambiguous_paid_lines", basisStatus: expected.status, evidence: expected.evidence || "",
      matchedLines: matches.map(({line}) => line.label)
    };
    if (!matches.length) return {
      id: expected.id || "expected-" + (index + 1), code: expected.code, label: expected.label,
      expected: euros(expected.amountCents), paid: null, difference: null,
      status: "missing_from_payslip", basisStatus: expected.status, evidence: expected.evidence || "", matchedLines: []
    };
    const {line, i} = matches[0]; used.add(i);
    const paidField = expected.paidField || "competence";
    const paidCents = euroCents(line[paidField]);
    if (paidCents === null) return {
      id: expected.id || "expected-" + (index + 1), code: expected.code, label: expected.label,
      expected: euros(expected.amountCents), paid: null, difference: null,
      status: "paid_amount_unreadable", basisStatus: expected.status, evidence: expected.evidence || "", matchedLines: [line.label]
    };
    const delta = paidCents - expected.amountCents;
    return {
      id: expected.id || "expected-" + (index + 1), code: expected.code, label: expected.label,
      expected: euros(expected.amountCents), paid: euros(paidCents), difference: euros(delta),
      status: Math.abs(delta) <= Math.max(0, Number(toleranceCents) || 0) ? "matched" : delta > 0 ? "paid_more_than_expected" : "amount_difference",
      basisStatus: expected.status, paidField, evidence: expected.evidence || "", matchedLines: [line.label]
    };
  });
  const unverifiedPaidLines = paidLines.map((line, i) => ({line, i}))
    .filter(({i}) => !used.has(i))
    .map(({line}) => ({code: line.code || "", label: line.label || "", competence: euroCents(line.competence) == null ? null : euros(euroCents(line.competence)), withholding: euroCents(line.withholding) == null ? null : euros(euroCents(line.withholding)), benefit: euroCents(line.benefit) == null ? null : euros(euroCents(line.benefit))}));
  const status = !items.length ? "no_verified_expectations"
    : items.some(item => ["amount_difference", "missing_from_payslip", "ambiguous_paid_lines", "paid_amount_unreadable"].includes(item.status)) ? "attention"
    : items.some(item => item.status === "paid_more_than_expected") ? "informational"
    : "matched";
  return {
    schema: "turnigpg.expected-vs-paid.v1",
    status,
    comparedCount: items.length,
    matchedCount: items.filter(item => item.status === "matched").length,
    items,
    unverifiedPaidLines,
    note: "Le competenze sono confrontate solo con importi contrattuali verificati per profilo e data. I benefici user-confirmed sono confrontati separatamente sul campo beneficio e non costituiscono una conclusione legale. Nessun importo viene stimato."
  };
}
