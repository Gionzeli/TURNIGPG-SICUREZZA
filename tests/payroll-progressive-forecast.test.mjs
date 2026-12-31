import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("progressive payroll exposes hours beyond the monthly divisor separately", () => {
  assert.match(index, /hoursBeyondMonthlyReference=Math\.max\(0,Number\(\(progressHours-monthlyHours\)\.toFixed\(2\)\)\)/);
  assert.match(index, /Ore oltre divisore mensile · non automaticamente retribuite/);
});

test("candidate overtime uses only elapsed minutes and remains separate from gross", () => {
  assert.match(index, /_breakdown:\{totalMinutes:Math\.round\(hours\*60\)\}/);
  assert.match(index, /progressCandidateOvertime=\[\.\.\.progressOvertimeByShift\.values\(\)\]/);
  assert.match(index, /Straordinario candidato sulle ore trascorse · da verificare/);
  assert.match(index, /const accruedGross=fixedAccrued===null\?null:fixedAccrued\+pastVar/);
  assert.match(index, /Lo straordinario candidato è una quantità da verificare, non un importo dovuto/);
});

test("monthly fixed accrual remains capped and no archive persistence is introduced", () => {
  assert.match(index, /Math\.min\(fixed,fixed\/monthlyHours\*progressHours\)/);
  assert.doesNotMatch(index, /localStorage\.setItem\([^\n]*(?:forecast|progressive)/i);
});

test("candidate overtime excludes a day with nested overlapping shifts", () => {
  const block = index.match(/function dailyOvertimeMap\\(list\\)\\{[\\s\\S]*?\\n\\}/)?.[0] || "";
  assert.match(block, /maxEnd=-Infinity/);
  assert.match(block, /row\.start<maxEnd/);
  assert.match(block, /maxEnd=Math\.max\(maxEnd,row\.end\)/);
});
