import test from "node:test";
import assert from "node:assert/strict";
import { calculateShiftTotals } from "../src/shift-time-calculator.js";

test("sums normal, split and overnight shifts without losing minutes", () => {
  const result = calculateShiftTotals([
    { date: "2026-11-16", shifts: [{ start: "06:00", end: "14:00" }, { start: "18:00", end: "22:00" }] },
    { date: "2026-11-17", shifts: [{ start: "22:00", end: "06:00" }] }
  ]);
  assert.equal(result.totalMinutes, 1200);
  assert.equal(result.totalHours, 20);
  assert.equal(result.nightMinutes, 480);
  assert.equal(result.nightHours, 8);
  assert.deepEqual(result.days.map(day => day.minutes), [720, 480]);
});

test("counts only the part of a shift inside 22:00-06:00 as night", () => {
  const result = calculateShiftTotals([
    { date: "2026-12-01", shifts: [{ start: "20:00", end: "02:00" }] }
  ]);
  assert.equal(result.totalMinutes, 360);
  assert.equal(result.nightMinutes, 240);
});

test("rejects overlapping intervals on the same date", () => {
  assert.throws(() => calculateShiftTotals([
    { date: "2026-12-01", shifts: [{ start: "06:00", end: "12:00" }, { start: "11:00", end: "14:00" }] }
  ]), /sovrapposti/);
});

test("detects overlaps when an overnight shift crosses into the next date", () => {
  assert.throws(() => calculateShiftTotals([
    { date: "2026-12-01", shifts: [{ start: "22:00", end: "06:00" }] },
    { date: "2026-12-02", shifts: [{ start: "04:00", end: "08:00" }] }
  ]), /sovrapposti/);
});

test("rejects unknown dates, invalid clocks and zero-duration/full-day ambiguity", () => {
  assert.throws(() => calculateShiftTotals([{ date: null, shifts: [{ start: "08:00", end: "16:00" }] }]), /Data turno/);
  assert.throws(() => calculateShiftTotals([{ date: "2026-12-01", shifts: [{ start: "25:00", end: "06:00" }] }]), /Orario/);
  assert.throws(() => calculateShiftTotals([{ date: "2026-12-01", shifts: [{ start: "08:00", end: "08:00" }] }]), /durata nulla/);
});
