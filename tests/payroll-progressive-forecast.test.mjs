import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("progressive payroll exposes hours beyond the monthly divisor separately", () => {
  assert.match(index, /hoursBeyondMonthlyReference=Math\\.max\\(0,Number\\(\\(progressHours-monthlyHours\\)\\.toFixed\\(2\\)\\)\\)/);
  assert.match(index, /Ore oltre divisore mensile · non automaticamente retribuite/);
});

test("candidate overtime uses only elapsed minutes and remains separate from gross", () => {
  assert.match(index, /_breakdown:\\{totalMinutes:Math\\.round\\(hours\\*60\\)\\}/);
  assert.match(index, /progressCandidateOvertime=\\[\\.\\.\\.progressOvertimeByShift\\.values\\(\\)\\]/);
  assert.match(index, /Straordinario candidato sulle ore trascorse · da verificare/);
  assert.match(index, /const accruedGross=fixedAccrued===null\\?null:fixedAccrued\\+pastVar/);
  assert.match(index, /Lo straordinario candidato è una quantità da verificare, non un importo dovuto/);
});

test("monthly fixed accrual remains capped and no archive persistence is introduced", () => {
  assert.match(index, /Math\\.min\\(fixed,fixed\\/monthlyHours\\*progressHours\\)/);
  assert.doesNotMatch(index, /localStorage\\.setItem\\([^\\n]*(?:forecast|progressive)/i);
});

function loadDailyOvertimeMap() {
  const block = index.match(/function dailyOvertimeMap\\(list\\)\\{[\\s\\S]*?\\n\\}/)?.[0];
  assert.ok(block, "dailyOvertimeMap must be present in index.html");
  return new Function(
    "WORK",
    "isWorkEntry",
    "S",
    "X",
    block + "; return dailyOvertimeMap;"
  )(
    ["turno"],
    shift => shift.type === "turno",
    { profile: { ccnl: "HV17", section: "vigilanza_armata", role: "GPG" } },
    { role: "gpg" }
  );
}

test("candidate overtime excludes a day with a nested overlap beyond the immediately previous shift", () => {
  const dailyOvertimeMap = loadDailyOvertimeMap();
  const shifts = [
    { id: "a", type: "turno", date: "2026-12-10", start_time: "08:00", end_time: "20:00" },
    { id: "b", type: "turno", date: "2026-12-10", start_time: "09:00", end_time: "10:00" },
    { id: "c", type: "turno", date: "2026-12-10", start_time: "11:00", end_time: "12:00" }
  ];

  const result = dailyOvertimeMap(shifts);
  assert.equal(result.get("a"), 0);
  assert.equal(result.get("b"), 0);
  assert.equal(result.get("c"), 0);
});

test("candidate overtime starts only after 7 hours and 15 minutes on a non-overlapping day", () => {
  const dailyOvertimeMap = loadDailyOvertimeMap();
  const shifts = [
    { id: "a", type: "turno", date: "2026-12-11", start_time: "08:00", end_time: "12:00" },
    { id: "b", type: "turno", date: "2026-12-11", start_time: "12:00", end_time: "20:00" }
  ];

  const result = dailyOvertimeMap(shifts);
  assert.equal(result.get("a"), 0);
  assert.equal(result.get("b"), 0.75);
});
