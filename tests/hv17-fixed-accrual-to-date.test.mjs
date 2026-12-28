import test from "node:test";
import assert from "node:assert/strict";
import { calculateHv17FixedAccrualToDate } from "../src/core/payroll/hv17-monthly-fixed-entitlement.mjs";

const archivedRule = { id: "HV17-ART113-RETRIBUZIONE-MENSILE", source: "HV17 art. 113" };

function register({ through = 10, units = 1, missing = null } = {}) {
  return {
    coveragePeriod: "2026-09",
    days: Array.from({ length: through }, (_, index) => ({
      date: `2026-09-${String(index + 1).padStart(2, "0")}`,
      fixed_pay_day_units: missing === index + 1 ? undefined : units
    }))
  };
}

test("calculates fixed gross to date only from explicit certified day units", () => {
  const result = calculateHv17FixedAccrualToDate({
    monthlyFixedCents: 152888,
    competenceDate: "2026-09-30",
    asOfDate: "2026-09-10",
    attendance: register({ through: 10 }),
    archivedRule
  });
  assert.equal(result.status, "calculated");
  assert.equal(result.payableDayUnits, 10);
  assert.equal(result.accruedFixed, 588.03);
  assert.equal(result.dailyDivisor, 26);
});

test("does not infer payable days from shifts or missing day-unit evidence", () => {
  const result = calculateHv17FixedAccrualToDate({
    monthlyFixedCents: 152888,
    competenceDate: "2026-09-30",
    asOfDate: "2026-09-10",
    attendance: register({ through: 10, missing: 4 })
  });
  assert.equal(result.status, "incomplete");
  assert.equal(result.accruedFixed, null);
});

test("rejects dates outside the competence and duplicate attendance dates", () => {
  const outside = calculateHv17FixedAccrualToDate({
    monthlyFixedCents: 152888,
    competenceDate: "2026-09-30",
    asOfDate: "2026-10-01",
    attendance: register({ through: 10 })
  });
  assert.equal(outside.status, "incomplete");

  const duplicate = register({ through: 10 });
  duplicate.days.push({ ...duplicate.days[0] });
  const result = calculateHv17FixedAccrualToDate({
    monthlyFixedCents: 152888,
    competenceDate: "2026-09-30",
    asOfDate: "2026-09-10",
    attendance: duplicate
  });
  assert.equal(result.status, "incomplete");
});

test("does not allow more than one payable unit per date and caps monthly accrual at 26 daily-rate units", () => {
  const overUnit = calculateHv17FixedAccrualToDate({
    monthlyFixedCents: 152888,
    competenceDate: "2026-09-30",
    asOfDate: "2026-09-01",
    attendance: register({ through: 1, units: 1.5 })
  });
  assert.equal(overUnit.status, "incomplete");

  const overMonth = calculateHv17FixedAccrualToDate({
    monthlyFixedCents: 152888,
    competenceDate: "2026-09-30",
    asOfDate: "2026-09-30",
    archivedRule,
    attendance: {
      coveragePeriod: "2026-09",
      days: Array.from({ length: 30 }, (_, index) => ({
        date: `2026-09-${String(index + 1).padStart(2, "0")}`,
        fixed_pay_day_units: 1
      }))
    }
  });
  assert.equal(overMonth.status, "calculated");
  assert.equal(overMonth.payableDayUnits, 26);
  assert.equal(overMonth.recordedPayableDayUnits, 30);
  assert.equal(overMonth.accruedFixed, 1528.88);
});

test("subtracts explicitly recorded unpaid hours using the 173 hourly divisor", () => {
  const attendance = register({ through: 10 });
  attendance.days[4].unpaid_hours = 2;
  const result = calculateHv17FixedAccrualToDate({
    monthlyFixedCents: 152888,
    competenceDate: "2026-09-30",
    asOfDate: "2026-09-10",
    attendance,
    archivedRule
  });
  assert.equal(result.status, "calculated");
  assert.equal(result.payableDayUnits, 10);
  assert.equal(result.unpaidHours, 2);
  assert.equal(result.accruedFixed, 570.36);
});


test("requires the archived HV17 rule before calculating fixed accrual", () => {
  const result = calculateHv17FixedAccrualToDate({
    monthlyFixedCents: 152888,
    competenceDate: "2026-09-30",
    asOfDate: "2026-09-10",
    attendance: register({ through: 10 })
  });
  assert.equal(result.status, "incomplete");
  assert.match(result.note, /regola HV17 art\. 113/);
});
