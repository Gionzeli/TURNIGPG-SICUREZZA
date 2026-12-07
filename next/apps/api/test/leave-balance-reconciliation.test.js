import test from "node:test";
import assert from "node:assert/strict";
import { reconcileLeaveBalances } from "../src/leave-balance-reconciliation.js";

const confirmed = (value, unit = "hours") => ({ value, unit, confirmed: true });
const previousBalances = { vacation: { residual: confirmed("20,00") } };
const currentBalances = { vacation: { accrued: confirmed("10,00"), used: confirmed("8,00"), residual: confirmed("22,00") } };

test("reconciles consecutive confirmed leave balances exactly", () => {
  const result = reconcileLeaveBalances({
    previousPeriod: "2026-10", currentPeriod: "2026-11", previousBalances, currentBalances
  });
  assert.equal(result.status, "partially_reconciled");
  assert.equal(result.categories[0].expectedResidual, "22");
  assert.equal(result.categories[0].difference, "0");
});

test("flags a declared residual that differs from movements", () => {
  const result = reconcileLeaveBalances({
    previousPeriod: "2026-10", currentPeriod: "2026-11",
    previousBalances,
    currentBalances: { vacation: { ...currentBalances.vacation, residual: confirmed("23,00") } }
  });
  assert.equal(result.status, "differences_found");
  assert.equal(result.categories[0].status, "mismatch");
  assert.equal(result.categories[0].difference, "1");
});

test("does not compare missing or unconfirmed data", () => {
  const result = reconcileLeaveBalances({
    previousPeriod: "2026-10", currentPeriod: "2026-11",
    previousBalances,
    currentBalances: { vacation: { accrued: confirmed("10"), used: { ...confirmed("8"), confirmed: false }, residual: confirmed("22") } }
  });
  assert.equal(result.categories[0].status, "incomplete");
});

test("rejects non-consecutive periods and unit mismatches", () => {
  assert.equal(reconcileLeaveBalances({ previousPeriod: "2026-09", currentPeriod: "2026-11" }).status, "period_not_consecutive");
  const result = reconcileLeaveBalances({
    previousPeriod: "2026-10", currentPeriod: "2026-11",
    previousBalances,
    currentBalances: { vacation: { accrued: confirmed("10", "days"), used: confirmed("8"), residual: confirmed("22") } }
  });
  assert.equal(result.categories[0].status, "unit_mismatch");
});


test("reconciles permits independently from vacation and ROL", () => {
  const result = reconcileLeaveBalances({
    previousPeriod: "2026-10",
    currentPeriod: "2026-11",
    previousBalances: { permits: { residual: confirmed("12", "hours") } },
    currentBalances: { permits: {
      accrued: confirmed("8", "hours"),
      used: confirmed("2", "hours"),
      residual: confirmed("18", "hours")
    } }
  });
  const permits = result.categories.find(item => item.category === "permits");
  assert.equal(permits.status, "matched");
  assert.equal(permits.expectedResidual, "18");
});
