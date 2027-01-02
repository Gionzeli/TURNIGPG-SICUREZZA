import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("chartHTML groups annual shifts in one pass instead of filtering the archive 12 times", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("function chartHTML(){");
  const end = html.indexOf("\nfunction ", start + 10);
  assert.notEqual(start, -1, "chartHTML must exist");
  assert.notEqual(end, -1, "chartHTML must end before the next function");
  const source = html.slice(start, end);

  let filterCalls = 0;
  let calcCalls = 0;
  const rawShifts = [
    { date: "2027-01-03", start_time: "08:00" },
    { date: "2027-01-04", start_time: "08:00" },
    { date: "2027-02-05", start_time: "08:00" },
    { date: "2026-12-31", start_time: "08:00" }
  ];
  const shifts = new Proxy(rawShifts, {
    get(target, property, receiver) {
      if (property === "filter") filterCalls++;
      return Reflect.get(target, property, receiver);
    }
  });
  const context = {
    S: { month: "2027-01", shifts, params: {} },
    X: { real: {} },
    pad: value => String(value).padStart(2, "0"),
    calc: list => { calcCalls++; return { net: 1000 + list.length }; },
    monthShifts: () => shifts.filter(shift => shift.date.startsWith("2027-01")),
    eur: value => String(value),
  };

  const result = vm.runInNewContext(source + "\nchartHTML()", context);
  assert.match(result, /Netto dell’anno e confronto/);
  assert.match(result, /<svg/);
  assert.equal(filterCalls, 1, "only the selected-month helper should filter the shifts");
  assert.equal(calcCalls, 2, "the selected-month comparison must reuse its annual chart estimate");
});
