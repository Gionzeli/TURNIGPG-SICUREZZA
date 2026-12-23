import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf("function effectiveShiftHours(");
const end = html.indexOf("\\n const PIANT", start);
assert.ok(start >= 0 && end > start, "monthly detail must use the effective elapsed-hours function");
const source = html.slice(start, end);
const effectiveShiftHours = new Function("today", `${source}; return effectiveShiftHours;`)(() => "2026-12-23");

const dec23 = {
  date: "2026-12-23",
  start_time: "18:00",
  end_time: "06:00",
  hours: 12
};

test("excludes the December 23 weekly-rest shift before its 18:00 start", () => {
  assert.equal(effectiveShiftHours(dec23, new Date("2026-12-23T13:41:00")), 0);
});

test("counts only elapsed time while the December 23 overnight shift is in progress", () => {
  assert.equal(effectiveShiftHours(dec23, new Date("2026-12-23T19:00:00")), 1);
});

test("counts the full overnight shift only after its 06:00 end", () => {
  assert.equal(effectiveShiftHours(dec23, new Date("2026-12-24T06:00:00")), 12);
});

test("keeps the December 15 shift duration exact before decimal display rounding", () => {
  const dec15 = { date: "2026-12-15", start_time: "23:59", end_time: "08:00", hours: 8.02 };
  assert.equal(effectiveShiftHours(dec15, new Date("2026-12-16T08:00:00")), 481 / 60);
});
