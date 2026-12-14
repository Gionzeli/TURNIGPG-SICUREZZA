import test from "node:test";
import assert from "node:assert/strict";
import { reviewHv17RestCompensation } from "../../src/payroll/hv17-rest-compensation-review.js";

function adapted({ shifts = [], absences = [], payrollLines = [], ledgerRows = [] } = {}) {
  return {
    shifts, absences, payrollLines,
    payrollLedger: { rows: ledgerRows }
  };
}

test("compares explicit worked-rest days with the printed Securpol quantity without inferring recovery", () => {
  const result = reviewHv17RestCompensation({
    adaptedResult: adapted({
      shifts: [
        { date: "2026-12-01", kind: "rest" },
        { date: "2026-12-08", kind: "rest" }
      ],
      absences: [{ date: "2026-12-10", type: "riposo_compensativo" }],
      payrollLines: [{
        payrollRole: "weekly-rest-not-recovered-40",
        quantity: 2, quantityUnit: "days"
      }],
      ledgerRows: [{
        amount: 174, amountParseStatus: "parsed", includedInTotals: true,
        duplicateCandidate: false
      }]
    })
  });
  assert.equal(result.workedRestDays, 2);
  assert.deepEqual(result.compensatoryRestDates, ["2026-12-10"]);
  assert.equal(result.printedQuantity, 2);
  assert.equal(result.printedAmount, 174);
  assert.equal(result.status, "quantity-equal-recovery-unverified");
  assert.equal(result.recoveryLinkageVerified, false);
  assert.equal(result.monetaryEntitlementCalculated, false);
});

test("keeps quantity differences as review evidence, not as a wage error", () => {
  const result = reviewHv17RestCompensation({
    adaptedResult: adapted({
      shifts: [{ date: "2026-12-01", kind: "rest" }, { date: "2026-12-08", kind: "rest" }],
      payrollLines: [{ payrollRole: "weekly-rest-not-recovered-40", quantity: 1, quantityUnit: "days" }]
    })
  });
  assert.equal(result.status, "quantity-differs-recovery-unverified");
  assert.equal(result.printedAmount, null);
});

test("blocks comparison when the payroll quantity unit is not explicit in days", () => {
  const result = reviewHv17RestCompensation({
    adaptedResult: adapted({
      shifts: [{ date: "2026-12-01", kind: "rest" }],
      payrollLines: [{ payrollRole: "weekly-rest-not-recovered-40", quantity: 1, quantityUnit: "unknown" }]
    })
  });
  assert.equal(result.status, "quantity-or-unit-not-comparable");
  assert.equal(result.printedQuantity, null);
});

test("does not use a duplicate payroll line as reliable compensation evidence", () => {
  const result = reviewHv17RestCompensation({
    adaptedResult: adapted({
      shifts: [{ date: "2026-12-01", kind: "rest" }],
      payrollLines: [{ payrollRole: "weekly-rest-not-recovered-40", quantity: 1, quantityUnit: "days" }],
      ledgerRows: [{ duplicateCandidate: true, includedInTotals: false, amountParseStatus: "parsed", amount: 174 }]
    })
  });
  assert.equal(result.status, "duplicate-payroll-evidence-review");
  assert.equal(result.printedAmount, null);
});


test("keeps the G4 sixth-day allowance separate from Securpol weekly-rest compensation", () => {
  const result = reviewHv17RestCompensation({
    adaptedResult: adapted({
      shifts: [{ date: "2026-12-01", kind: "rest" }],
      payrollLines: [{
        payrollRole: "sixth-day-allowance",
        quantity: 1, quantityUnit: "days"
      }],
      ledgerRows: [{
        amount: 12.5, amountParseStatus: "parsed", includedInTotals: true,
        duplicateCandidate: false
      }]
    })
  });
  assert.equal(result.status, "no-payroll-role-evidence");
  assert.equal(result.printedQuantity, null);
  assert.equal(result.printedAmount, null);
  assert.equal(result.payrollEvidence.length, 1);
  assert.equal(result.payrollEvidence[0].role, "sixth-day-allowance");
  assert.equal(result.payrollEvidence[0].printedQuantity, 1);
  assert.equal(result.payrollEvidence[0].printedAmount, 12.5);
  assert.equal(result.payrollEvidence[0].relationshipToWeeklyRest,
    "distinct-role-not-equivalent-to-weekly-rest");
  assert.equal(result.recoveryLinkageVerified, false);
});
