import { resolveHv17PremiumCandidates } from "./hv17-contract-rules.js";
import { priceHv17PremiumCandidates } from "./hv17-premium-pricing.js";

function money(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Joins already classified monthly shift groups to HV17 rule resolution,
 * premium pricing and explicitly mapped payroll evidence.
 *
 * Group quantities must be supplied in the unit required by each resolved
 * candidate. No hours, service type, recovery, overtime or cumulation is
 * inferred here. Payroll-role mappings are caller-confirmed, not label guesses.
 */
export function reviewHv17PremiumPayroll({
  section,
  referenceDate,
  groups,
  hourlyBaseRate = null,
  dailyBaseRate = null,
  payrollLines = [],
  payrollLedger = null,
  payrollRoleByCandidateCode = {}
}) {
  if (!Array.isArray(groups)) throw new TypeError("Gruppi turno per maggiorazioni obbligatori");
  if (!Array.isArray(payrollLines)) throw new TypeError("Righe cedolino non valide");
  if (!payrollRoleByCandidateCode || typeof payrollRoleByCandidateCode !== "object" ||
      Array.isArray(payrollRoleByCandidateCode)) {
    throw new TypeError("Mappatura esplicita causale/voce cedolino non valida");
  }

  const ledgerRows = Array.isArray(payrollLedger?.rows) ? payrollLedger.rows : [];
  const evidence = new Map();
  const unresolved = [];
  const groupResults = [];

  for (const [index, group] of groups.entries()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(group?.date ?? ""))) {
      throw new TypeError("Data gruppo maggiorazione non valida all'indice " + index);
    }
    const resolved = resolveHv17PremiumCandidates({
      ...group,
      section,
      referenceDate
    });
    const priced = priceHv17PremiumCandidates({
      candidates: resolved.candidates,
      hourlyBaseRate,
      dailyBaseRate,
      quantities: group.quantities ?? {},
      cumulationConfirmed: group.cumulationConfirmed === true
    });

    for (const item of priced.items) {
      const current = evidence.get(item.code) ?? {
        code: item.code,
        expectedAmount: 0,
        pricedGroups: 0,
        manualReviewGroups: 0,
        dates: [],
        ratePercent: item.ratePercent,
        unit: item.unit
      };
      current.dates.push(group.date);
      if (item.status === "priced") {
        current.expectedAmount = money(current.expectedAmount + item.premiumAmount);
        current.pricedGroups += 1;
      } else {
        current.manualReviewGroups += 1;
        unresolved.push({ date: group.date, code: item.code, reason: item.reason });
      }
      evidence.set(item.code, current);
    }

    groupResults.push({
      date: group.date,
      candidates: resolved.candidates,
      pricing: priced,
      requiresManualCumulationCheck: resolved.requiresManualCumulationCheck ||
        priced.totalStatus === "requires-cumulation-review"
    });
  }

  const items = [...evidence.values()].map(item => {
    const role = String(payrollRoleByCandidateCode[item.code] ?? "").trim() || null;
    if (!role) {
      return {
        ...item,
        payrollRole: null,
        actualAmount: null,
        difference: null,
        status: item.manualReviewGroups ? "manual-review" : "expected-only-no-payroll-role-map"
      };
    }

    const matching = payrollLines.map((line, index) => ({ line, index }))
      .filter(({ line }) => line?.payrollRole === role);
    if (!matching.length) {
      return {
        ...item,
        payrollRole: role,
        actualAmount: null,
        difference: null,
        status: item.manualReviewGroups ? "manual-review" : "payroll-role-not-found"
      };
    }

    const ledgerEvidence = matching.map(({ index }) => ledgerRows[index]);
    const hasDuplicate = ledgerEvidence.some(row => row?.duplicateCandidate === true);
    const validAmounts = matching.every(({ line }, i) => {
      const ledger = ledgerEvidence[i];
      return Number.isFinite(Number(line?.amount)) &&
        line?.amountParseStatus === "parsed" &&
        ledger?.includedInTotals === true &&
        ledger?.amountParseStatus === "parsed" &&
        Number.isFinite(Number(ledger?.amount));
    });
    const actualAmount = !hasDuplicate && validAmounts
      ? money(matching.reduce((sum, entry) => sum + Number(entry.line.amount), 0))
      : null;
    const difference = actualAmount === null || item.manualReviewGroups
      ? null : money(actualAmount - item.expectedAmount);
    return {
      ...item,
      payrollRole: role,
      payrollRowsFound: matching.length,
      actualAmount,
      difference,
      status: hasDuplicate ? "duplicate-payroll-evidence-review"
        : !validAmounts ? "payroll-amount-not-verified"
          : item.manualReviewGroups ? "expected-amount-incomplete"
            : Math.abs(difference) <= 0.02 ? "amount-match" : "amount-difference-review"
    };
  });

  return {
    status: unresolved.length || items.some(item =>
      !["amount-match"].includes(item.status)
    ) ? "premium-review-requires-manual-review" : "premium-review-complete",
    section,
    referenceDate,
    groups: groupResults,
    items,
    unresolved,
    monetaryComparisonPerformed: items.some(item => item.actualAmount !== null),
    premiumsSummedAcrossOverlaps: false,
    legalEntitlementCertified: false,
    note: "Confronto economico preliminare: i gruppi e le quantità devono essere classificati esplicitamente. Il collegamento causale/voce cedolino richiede una mappatura confermata. Importi parziali, duplicati e cumuli non confermati non producono differenze definitive né certificano un credito."
  };
}
