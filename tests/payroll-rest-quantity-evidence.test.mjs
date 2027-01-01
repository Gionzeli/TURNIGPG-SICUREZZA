import test from "node:test";
import assert from "node:assert/strict";
import { reconcileWorkedRestQuantityEvidence } from "../src/core/payroll/payroll-rest-quantity-evidence.mjs";

test("reports paid non-goduti days as aggregated and unattributed when dates are unavailable", () => {
  const result = reconcileWorkedRestQuantityEvidence({
    payrollLines: [{
      label: "RIPOSI NON GODUTI 40%",
      quantity: "2,00000",
      unit: "GG",
      competence: 167.29
    }],
    shifts: [
      { date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00" },
      { date: "2026-09-19", type: "riposo_compensativo", rest_role: "compensatory_rest" }
    ]
  });
  assert.equal(result.status, "attribution_unavailable");
  assert.equal(result.paidDays, 2);
  assert.equal(result.paidDaysAttribution, "not_inferred_from_payslip_line");
  assert.equal(result.explicitWorkedRestDays, 0);
  assert.deepEqual(result.explicitWorkedRestDates, []);
  assert.equal(result.differenceDays, null);
});

test("matches explicitly recorded worked weekly and compensatory rest days", () => {
  const result = reconcileWorkedRestQuantityEvidence({
    payrollLines: [{ label: "Riposi non goduti", quantity: "2,00", unit: "GG" }],
    shifts: [
      { date: "2026-09-10", type: "riposo_lavorato", rest_role: "weekly_rest" },
      { date: "2026-09-19", type: "riposo_compensativo_lavorato", rest_role: "compensatory_rest" }
    ]
  });
  assert.equal(result.status, "matched");
  assert.equal(result.explicitWorkedRestDays, 2);
  assert.deepEqual(result.explicitWorkedRestDates, ["2026-09-10", "2026-09-19"]);
});

test("counts a split worked-rest day once, not once per shift segment", () => {
  const result = reconcileWorkedRestQuantityEvidence({
    payrollLines: [{ label: "Riposi non goduti", quantity: "1,00", unit: "GG" }],
    shifts: [
      { date: "2026-09-10", type: "riposo_lavorato", rest_role: "weekly_rest", start_time: "06:00", end_time: "14:00" },
      { date: "2026-09-10", type: "riposo_lavorato", rest_role: "weekly_rest", start_time: "14:00", end_time: "18:00" }
    ]
  });
  assert.equal(result.explicitWorkedWeeklyRestDays, 1);
  assert.equal(result.explicitWorkedRestDays, 1);
  assert.deepEqual(result.explicitWorkedRestDates, ["2026-09-10"]);
  assert.equal(result.status, "matched");
});

test("flags a quantity difference only when explicit worked-rest dates exist", () => {
  const result = reconcileWorkedRestQuantityEvidence({
    payrollLines: [{ label: "Riposi non goduti", quantity: "2,00", unit: "GG" }],
    shifts: [{ date: "2026-09-10", type: "riposo_lavorato", rest_role: "weekly_rest" }]
  });
  assert.equal(result.status, "quantity_difference");
  assert.equal(result.differenceDays, 1);
});

test("flags conflicting weekly and compensatory roles on the same calendar date", () => {
  const result = reconcileWorkedRestQuantityEvidence({
    payrollLines: [{ label: "Riposi non goduti", quantity: "1,00", unit: "GG" }],
    shifts: [
      { date: "2026-09-10", type: "riposo_lavorato", rest_role: "weekly_rest" },
      { date: "2026-09-10", type: "riposo_compensativo_lavorato", rest_role: "compensatory_rest" }
    ]
  });
  assert.equal(result.explicitWorkedRestDays, 1);
  assert.deepEqual(result.conflictingRoleDates, ["2026-09-10"]);
  assert.equal(result.status, "conflicting_shift_rest_roles");
});

test("keeps paid non-goduti quantity unattributed without explicit worked-rest dates", () => {
  const result = reconcileWorkedRestQuantityEvidence({
    payrollLines: [{ label: "Riposi non goduti", quantity: "2,00", unit: "GG" }],
    shifts: [
      { date: "2026-09-10", type: "turno", start_time: "06:00", end_time: "14:00" },
      { date: "2026-09-11", type: "riposo", rest_role: "weekly_rest" }
    ]
  });
  assert.equal(result.status, "attribution_unavailable");
  assert.equal(result.explicitWorkedRestDays, 0);
});

test("does not guess when printed unit or quantity is unreadable", () => {
  const result = reconcileWorkedRestQuantityEvidence({
    payrollLines: [{ label: "Riposi non goduti", quantity: "2,00", unit: null }],
    shifts: []
  });
  assert.equal(result.status, "paid_quantity_unreadable");
});
