import test from "node:test";
import assert from "node:assert/strict";
import { analyzeHv17GpgPaidPauses } from "../src/core/payroll/hv17-gpg-paid-pauses.mjs";

test("joins touching shift records across midnight and reports against the start date", () => {
  const result = analyzeHv17GpgPaidPauses({
    competenceDate: "2026-12-01",
    shifts: [
      { date: "2026-12-01", start_time: "22:00", end_time: "00:00" },
      { date: "2026-12-02", start_time: "00:00", end_time: "05:00" }
    ]
  });
  assert.equal(result.pendingCount, 1);
  assert.equal(result.pending[0].date, "2026-12-01");
  assert.equal(result.pending[0].status, "pause_not_documented");
});

test("uses next month's continuation to complete a service started on the last day of competence", () => {
  const shifts = [
    { date: "2026-12-31", start_time: "22:00", end_time: "00:00" },
    { date: "2027-01-01", start_time: "00:00", end_time: "06:30" }
  ];
  const december = analyzeHv17GpgPaidPauses({ competenceDate: "2026-12-01", shifts });
  assert.equal(december.pendingCount, 1);
  assert.equal(december.pending[0].date, "2026-12-31");
  const january = analyzeHv17GpgPaidPauses({ competenceDate: "2027-01-01", shifts });
  assert.equal(january.requiredDays, 0);
});

test("does not join different services separated by a real gap", () => {
  const result = analyzeHv17GpgPaidPauses({
    competenceDate: "2026-12-01",
    shifts: [
      { date: "2026-12-10", start_time: "22:00", end_time: "00:00" },
      { date: "2026-12-11", start_time: "00:01", end_time: "04:02" }
    ]
  });
  assert.equal(result.requiredDays, 0);
});

test("accepts pause evidence on the continuation segment of a continuous service", () => {
  const result = analyzeHv17GpgPaidPauses({
    competenceDate: "2026-12-01",
    shifts: [
      { date: "2026-12-10", start_time: "22:00", end_time: "00:00" },
      { date: "2026-12-11", start_time: "00:00", end_time: "05:00", pause_taken: true }
    ]
  });
  assert.equal(result.status, "documented");
  assert.equal(result.items[0].date, "2026-12-10");
});

test("infers competence only when all dated shifts belong to one month", () => {
  const result = analyzeHv17GpgPaidPauses({
    shifts: [{ date: "2026-12-10", start_time: "22:00", end_time: "05:00" }]
  });
  assert.equal(result.pendingCount, 1);
  assert.equal(result.pending[0].date, "2026-12-10");
});

test("requires an explicit competence when shifts span multiple months", () => {
  assert.throws(() => analyzeHv17GpgPaidPauses({
    shifts: [
      { date: "2026-12-31", start_time: "22:00", end_time: "23:00" },
      { date: "2027-01-02", start_time: "22:00", end_time: "23:00" }
    ]
  }), /competenceDate is required/);
});
