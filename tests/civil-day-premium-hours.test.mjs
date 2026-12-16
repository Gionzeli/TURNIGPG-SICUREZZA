import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const start = source.indexOf("function civilDayPremiumHours(");
const end = source.indexOf("\nfunction calc(list0)", start);
assert.ok(start >= 0 && end > start, "civil-day helper must remain present before calc");
const helperSource = source.slice(start, end);
const holiday = iso => ["2026-11-29", "2026-12-08"].includes(iso);
const civilDayPremiumHours = new Function("holiday", helperSource + "\nreturn civilDayPremiumHours;")(holiday);

test("overnight Sunday shift assigns only the Sunday segment to Sunday premium", () => {
  const result = civilDayPremiumHours({
    date: "2026-11-29", start_time: "22:00", end_time: "06:00", is_sunday: true
  }, 8);
  assert.equal(result.sundayHours, 2);
  assert.equal(result.holidayHours, 0);
});

test("overnight shift crossing into a holiday splits holiday hours by calendar day", () => {
  const result = civilDayPremiumHours({
    date: "2026-12-07", start_time: "22:00", end_time: "06:00", is_sunday: false
  }, 8);
  assert.equal(result.sundayHours, 0);
  assert.equal(result.holidayHours, 6);
});

test("holiday hours are not also counted as Sunday hours", () => {
  const result = civilDayPremiumHours({
    date: "2026-12-07", start_time: "22:00", end_time: "06:00", is_sunday: false
  }, 8);
  assert.equal(result.holidayHours, 6);
  assert.equal(Math.max(0, result.sundayHours - result.holidayHours), 0);
});

test("invalid or absent times preserve legacy date-based fallback", () => {
  assert.deepEqual(civilDayPremiumHours({date:"2026-11-29",is_sunday:true},8), {
    sundayHours:8, holidayHours:0
  });
});
