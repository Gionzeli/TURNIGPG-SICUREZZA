import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf("function effectiveShiftHours(");
const end = html.indexOf("\nconst PIANT", start);
assert.ok(start >= 0 && end > start, "monthly detail must use the effective elapsed-hours function");
const source = html.slice(start, end);
const effectiveShiftHours = new Function("today", `${source}; return effectiveShiftHours;`)(() => "2026-12-23");

const breakdownStart = html.indexOf("function effectiveShiftBreakdownMinutes(");
const breakdownEnd = html.indexOf("\nfunction renderHourBreakdown", breakdownStart);
assert.ok(breakdownStart >= 0 && breakdownEnd > breakdownStart, "hour breakdown must use the effective elapsed interval");
const breakdownSource = html.slice(breakdownStart, breakdownEnd);
const holiday = () => false;
const effectiveShiftBreakdownMinutes = new Function(
  "effectiveShiftHours",
  "holiday",
  `${breakdownSource}; return effectiveShiftBreakdownMinutes;`
)(effectiveShiftHours, holiday);

const dec23 = {
  date: "2026-12-23",
  start_time: "18:00",
  end_time: "06:00",
  hours: 12
};

test("does not count the first 14 minutes of a shift", () => {
  assert.equal(effectiveShiftHours(dec23, new Date("2026-12-23T18:14:00")), 0);
  assert.equal(effectiveShiftHours(dec23, new Date("2026-12-23T18:15:00")), 1 / 60);
});

test("counts only elapsed time after excluding the first 14 minutes", () => {
  assert.equal(effectiveShiftHours(dec23, new Date("2026-12-23T19:00:00")), 46 / 60);
});

test("excludes the first 14 minutes from a completed overnight shift", () => {
  assert.equal(effectiveShiftHours(dec23, new Date("2026-12-24T06:00:00")), 706 / 60);
});

test("keeps the December 15 shift duration exact after excluding the first 14 minutes", () => {
  const dec15 = { date: "2026-12-15", start_time: "23:59", end_time: "08:00", hours: 8.02 };
  assert.equal(effectiveShiftHours(dec15, new Date("2026-12-16T08:00:00")), 467 / 60);
});

test("applies the same 14-minute exclusion to day/night and Sunday/holiday breakdowns", () => {
  const result = effectiveShiftBreakdownMinutes(dec23, new Date("2026-12-24T06:00:00"));
  assert.equal(result.totalMinutes, 706);
  assert.equal(result.nightMinutes, 480);
  assert.equal(result.dayMinutes, 226);
  assert.equal(result.sundayMinutes, 0);
  assert.equal(result.holidayMinutes, 0);
});
