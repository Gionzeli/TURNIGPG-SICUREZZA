import test from "node:test";
import assert from "node:assert/strict";
import { mergeConsultantShiftSources } from "../src/core/payroll/consultant-shift-source-merge.mjs";

test("deduplicates the same app/PDF slot without doubling its worked minutes", () => {
  const app = [{ date: "2026-09-18", type: "turno", start_time: "06:00", end_time: "14:00", post: "Varco A" }];
  const pdf = [{ date: "2026-09-18", type: "turno", start_time: "06:00", end_time: "14:00", post: "Varco A", hours: 8, cycle_basis: "explicit_pdf" }];
  const result = mergeConsultantShiftSources(app, pdf);
  assert.equal(result.shifts.length, 1);
  assert.equal(result.shifts[0].hours, 8);
  assert.equal(result.conflicts.length, 0);
});

test("does not double-count a slot whose app and PDF causals conflict", () => {
  const app = [{ date: "2026-09-18", type: "turno", start_time: "06:00", end_time: "14:00", post: "Varco A" }];
  const pdf = [{ date: "2026-09-18", type: "riposo_lavorato", start_time: "06:00", end_time: "14:00", post: "Varco A", rest_role: "weekly_rest", cycle_basis: "explicit_pdf" }];
  const result = mergeConsultantShiftSources(app, pdf);
  assert.equal(result.shifts.length, 1);
  assert.equal(result.shifts[0].type, "riposo_lavorato");
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].reason, "causale_diversa");
});

test("does not merge separate posts or different time segments on the same day", () => {
  const app = [
    { date: "2026-09-18", type: "turno", start_time: "06:00", end_time: "14:00", post: "Varco A" },
    { date: "2026-09-18", type: "turno", start_time: "14:00", end_time: "18:00", post: "Varco B" }
  ];
  const result = mergeConsultantShiftSources(app, []);
  assert.equal(result.shifts.length, 2);
});

test("keeps a user-confirmed role over a conflicting imported inference", () => {
  const app = [{ date: "2026-09-18", type: "riposo", rest_role: "weekly_rest", cycle_basis: "user_confirmed", rest_confirmation_source: "user" }];
  const pdf = [{ date: "2026-09-18", type: "riposo", rest_role: "smonto", cycle_basis: "inferred_previous_shift" }];
  const result = mergeConsultantShiftSources(app, pdf);
  assert.equal(result.shifts.length, 1);
  assert.equal(result.shifts[0].rest_role, "weekly_rest");
  assert.equal(result.conflicts.length, 1);
});

test("flags conflicting no-time rest causals on the same date", () => {
  const app = [{ date: "2026-09-18", type: "riposo", rest_role: "weekly_rest" }];
  const pdf = [{ date: "2026-09-18", type: "smonto", rest_role: "smonto", cycle_basis: "explicit_pdf" }];
  const result = mergeConsultantShiftSources(app, pdf);
  assert.equal(result.shifts.length, 1);
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].reason, "causale_diversa");
});
