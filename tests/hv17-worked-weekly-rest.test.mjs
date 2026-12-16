import test from "node:test";
import assert from "node:assert/strict";
import { calculateHv17WorkedWeeklyRest } from "../src/core/payroll/hv17-worked-weekly-rest.mjs";

test("applies 30 percent when weekly rest is recovered within seven days", () => {
  const result = calculateHv17WorkedWeeklyRest({ competenceDate: "2026-09-01", records: [{ workedDate: "2026-09-02", recoveryDate: "2026-09-09", restRole: "weekly_rest", worked: true, dailyRateCents: 6000 }] });
  assert.equal(result.lines[0].ratePercent, 30);
  assert.equal(result.lines[0].amountCents, 1800);
});
test("applies 40 percent when weekly rest recovery is after day seven", () => {
  const result = calculateHv17WorkedWeeklyRest({ competenceDate: "2026-09-01", records: [{ workedDate: "2026-09-02", recoveryDate: "2026-09-10", restRole: "weekly_rest", worked: true, dailyRateCents: 6000 }] });
  assert.equal(result.lines[0].ratePercent, 40);
  assert.equal(result.lines[0].amountCents, 2400);
});
test("does not calculate smonto or compensatory rest and leaves missing recovery pending", () => {
  const result = calculateHv17WorkedWeeklyRest({ competenceDate: "2026-09-01", records: [
    { workedDate: "2026-09-02", restRole: "smonto", worked: true, dailyRateCents: 6000 },
    { workedDate: "2026-09-03", restRole: "compensatory_rest", worked: true, dailyRateCents: 6000 },
    { workedDate: "2026-09-04", restRole: "weekly_rest", worked: true, dailyRateCents: 6000 }
  ] });
  assert.equal(result.lines[0].status, "excluded");
  assert.equal(result.lines[1].status, "excluded");
  assert.equal(result.lines[2].status, "pending_recovery");
  assert.equal(result.totalCents, 0);
});
