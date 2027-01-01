import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getHv17SalaryComponents } from "../src/core/payroll/hv17-salary-tables.mjs";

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

function loadDailyOvertimeMap() {
  const block = index.match(/function dailyOvertimeMap\(list\)\{[\s\S]*?\n\}/)?.[0];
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


function loadForecastHarness({ shifts, now = "2026-12-31", fixed = 1553.4, monthlyHours = 173, pagaBase = fixed, scatti = 0, profile = {} }) {
  const start = index.indexOf("function refreshProgressiveForecast(");
  assert.notEqual(start, -1, "refreshProgressiveForecast must exist");
  const end = index.indexOf("function render()", start + 10);
  assert.notEqual(end, -1, "forecast function boundary must be identifiable");
  const source = index.slice(start, end);
  const elements = { forecast: { hidden: true, innerHTML: "" } };
  const S = { month: now.slice(0, 7), params: { paga_base: pagaBase, scatti, altre_fisse: 0, ore_mensili: monthlyHours, festivo_ora: 2, domenica_ora: 1, inps_rate: 0, irpef_rate: 0 }, profile };
  const X = { role: "gpg", payrollItems: [], payrollItemsMeta: {} };
  const calc = list => ({ fixed, rate: 12, gross: fixed + list.reduce((sum, shift) => sum + (Number(shift.variableGross) || 0), 0) });
  const effectiveShiftHours = shift => Number(shift.elapsedHours) || 0;
  const dailyOvertimeMap = list => new Map(list.map(shift => [shift.id, Number(shift.candidateOvertime) || 0]));
  const holidayStart = index.indexOf("function easter(");
  const holidayEnd = index.indexOf("function auto(", holidayStart);
  const premiumStart = index.indexOf("function civilDayPremiumHours(");
  const premiumEnd = index.indexOf("function calc(list0)", premiumStart);
  assert.ok(holidayStart >= 0 && holidayEnd > holidayStart && premiumStart >= 0 && premiumEnd > premiumStart);
  const civilDayPremiumHours = new Function(index.slice(holidayStart, holidayEnd) + index.slice(premiumStart, premiumEnd) + "; return civilDayPremiumHours;")();
  const isWorkEntry = shift => shift.type === "turno";
  const payrollMonthKey = () => "";
  const eur = value => Number(value).toFixed(2) + " €";
  const esc = value => String(value);
  const archivedPayrollReferenceItems = [];
  const archivedPayrollReferenceMonth = "";
  const run = new Function("window", "$", "S", "X", "monthShifts", "today", "effectiveShiftHours", "dailyOvertimeMap", "calc", "isWorkEntry", "payrollMonthKey", "eur", "esc", "archivedPayrollReferenceItems", "archivedPayrollReferenceMonth", "civilDayPremiumHours", source + "; return refreshProgressiveForecast;")(
    { getHv17SalaryComponents }, id => elements[id], S, X, () => shifts, () => now, effectiveShiftHours, dailyOvertimeMap, calc, isWorkEntry, payrollMonthKey, eur, esc, archivedPayrollReferenceItems, archivedPayrollReferenceMonth, civilDayPremiumHours
  );
  run(shifts, now, new Date(now + "T23:59:59"));
  return elements.forecast.innerHTML;
}

test("elapsed portions accrue hourly Sunday and holiday premiums but not unfinished flat items", () => {
  const html = loadForecastHarness({
    now: "2026-12-25",
    fixed: 1553.4,
    monthlyHours: 173,
    shifts: [{ id: "partial", type: "turno", date: "2026-12-24", start_time: "22:00", end_time: "06:00", hours: 8, elapsedHours: 3, variableGross: 35 }]
  });
  assert.ok(html.includes("Variabili già consolidate</span><b>2.00 €</b>"));
  assert.ok(html.includes("Lordo maturato fino a oggi</small><b>28.94 €</b>"));
});


test("partial overnight Sunday premium counts only elapsed Sunday minutes", () => {
  const holidayStart = index.indexOf("function easter(");
  const holidayEnd = index.indexOf("function auto(", holidayStart);
  const premiumStart = index.indexOf("function civilDayPremiumHours(");
  const premiumEnd = index.indexOf("function calc(list0)", premiumStart);
  const civil = new Function(index.slice(holidayStart, holidayEnd) + index.slice(premiumStart, premiumEnd) + "; return civilDayPremiumHours;")();
  const premiums = civil({ date: "2026-12-06", start_time: "22:00", end_time: "06:00" }, 3);
  assert.equal(premiums.sundayHours, 2);
  assert.equal(premiums.holidayHours, 0);
});

test("elapsed hours do not accrue holiday or Sunday premiums scheduled later in the shift", () => {
  const holidayStart = index.indexOf("function easter(");
  const holidayEnd = index.indexOf("function auto(", holidayStart);
  const premiumStart = index.indexOf("function civilDayPremiumHours(");
  const premiumEnd = index.indexOf("function calc(list0)", premiumStart);
  const civil = new Function(index.slice(holidayStart, holidayEnd) + index.slice(premiumStart, premiumEnd) + "; return civilDayPremiumHours;")();
  const premiums = civil({ date: "2026-12-24", start_time: "20:00", end_time: "04:00" }, 3);
  assert.equal(premiums.holidayHours, 0);
  assert.equal(premiums.sundayHours, 0);
});

test("a completed shift with a recognized variable increases accrued gross", () => {
  const html = loadForecastHarness({ shifts: [{ id: "done", type: "turno", date: "2026-12-10", hours: 200, elapsedHours: 200, variableGross: 25 }] });
  assert.ok(html.includes("Variabili già consolidate</span><b>25.00 €</b>"));
  assert.ok(html.includes("Lordo maturato fino a oggi</small><b>1578.40 €</b>"));
});

test("a shift still in progress does not count its uncompleted variable component", () => {
  const html = loadForecastHarness({ shifts: [{ id: "running", type: "turno", date: "2026-12-31", hours: 8, elapsedHours: 3, variableGross: 25 }] });
  assert.ok(html.includes("Variabili già consolidate</span><b>0.00 €</b>"));
  assert.ok(html.includes("Lordo maturato fino a oggi</small><b>26.94 €</b>"));
});

test("theoretical overtime value is displayed separately and never added to gross", () => {
  const html = loadForecastHarness({ shifts: [{ id: "candidate", type: "turno", date: "2026-12-10", hours: 200, elapsedHours: 200, variableGross: 0, candidateOvertime: 2 }] });
  assert.ok(html.includes("Straordinario candidato sulle ore trascorse · da verificare</span><b>2.00 h</b>"));
  assert.ok(html.includes("Valore teorico straordinario candidato · incluso nel totale simulato</span><b>24.00 €</b>"));
  assert.ok(html.includes("Tariffa oraria teorica straordinario</span><b>12.00 €</b>"));
  assert.ok(html.includes("Lordo maturato fino a oggi</small><b>1577.40 €</b>"));
  assert.ok(html.includes("1553.40 € consolidati + 24.00 € candidato"));
  assert.ok(html.includes("non diventa una competenza consolidata finché non viene verificato"));
});

test("hours beyond the monthly divisor do not increase capped fixed gross by themselves", () => {
  const html = loadForecastHarness({ shifts: [{ id: "long-month", type: "turno", date: "2026-12-31", hours: 200, elapsedHours: 200, variableGross: 0 }] });
  assert.ok(html.includes("Ore oltre divisore mensile · non automaticamente retribuite</span><b>27.00 h</b>"));
  assert.ok(html.includes("Variabili già consolidate</span><b>0.00 €</b>"));
  assert.ok(html.includes("Lordo maturato fino a oggi</small><b>1553.40 €</b>"));
});

test("the 60-second refresh and app-return refresh both recalculate the forecast", () => {
  assert.ok(index.includes("setInterval(()=>{if(!document.hidden&&S.month===today().slice(0,7)){const list=monthShifts();refreshProgressiveForecast(list,today(),new Date())"));
  assert.ok(index.includes('document.addEventListener("visibilitychange",()=>{if(!document.hidden&&S.month===today().slice(0,7)){const list=monthShifts();refreshProgressiveForecast(list,today(),new Date())'));
});

test("candidate overtime is integrated in gross and net simulation without changing consolidated totals", () => {
  const html = loadForecastHarness({ shifts: [{ id: "candidate-separate", type: "turno", date: "2026-12-10", hours: 200, elapsedHours: 200, variableGross: 0, candidateOvertime: 2 }] });
  assert.ok(html.includes("Lordo maturato fino a oggi</small><b>1577.40 €</b>"));
  assert.ok(html.includes("Lordo stimato a fine mese</small><b>1577.40 €</b>"));
  assert.ok(html.includes("1553.40 € consolidati + 24.00 € candidato"));
  assert.ok(html.includes("Netto simulato maturato"));
  assert.ok(!html.includes("Simulazione separata con straordinario candidato"));
});

test("candidate-inclusive simulated taxes use the same gross as the displayed simulated net", () => {
  assert.match(index, /moneyLine\('INPS sul maturato · '\+inpsRate\+'%',inpsRate>0&&candidateAccruedGross!==null\?candidateAccruedGross\*inpsRate\/100:null\)/);
  assert.match(index, /moneyLine\('IRPEF sul maturato · '\+irpefRate\+'%',irpefRate>0&&candidateAccruedGross!==null\?Math\.max\(0,candidateAccruedGross-candidateAccruedGross\*inpsRate\/100\)\*irpefRate\/100:null\)/);
  assert.match(index, /moneyLine\('INPS a fine mese',inpsRate>0&&candidateProjectedGross!==null\?candidateProjectedGross\*inpsRate\/100:null\)/);
  assert.match(index, /moneyLine\('IRPEF a fine mese',irpefRate>0&&candidateProjectedGross!==null\?Math\.max\(0,candidateProjectedGross-candidateProjectedGross\*inpsRate\/100\)\*irpefRate\/100:null\)/);
});

test("HV17 minimum comparison follows the selected competence and leaves simulated gross unchanged", () => {
  const profile = { ccnl: "HV17", section: "vigilanza_armata", level: "4" };
  const shifts = [{ id: "candidate", type: "turno", date: "2026-12-10", hours: 200, elapsedHours: 200, variableGross: 0, candidateOvertime: 2 }];
  const html = loadForecastHarness({ fixed: 1553.4, pagaBase: 1468.88, scatti: 84.52, profile, shifts });
  const withoutProfile = loadForecastHarness({ fixed: 1553.4, pagaBase: 1468.88, scatti: 84.52, shifts });
  assert.ok(html.includes("Minimo GPG livello 4 · competenza 2026-12"));
  assert.ok(html.includes("1528.88 €"));
  assert.ok(html.includes("Paga base personale configurata</span><b>1468.88 €"));
  assert.ok(html.includes("Differenza rispetto al minimo · da verificare</span><b>60.00 €"));
  assert.ok(html.includes("Lordo maturato fino a oggi</small><b>1577.40 €</b>"));
  assert.ok(withoutProfile.includes("Lordo maturato fino a oggi</small><b>1577.40 €</b>"));
  assert.ok(!withoutProfile.includes("Confronto informativo con il minimo HV17"));
});

test("HV17 minimum comparison uses the table effective before December 2026", () => {
  const html = loadForecastHarness({
    now: "2026-11-30", fixed: 1553.4, pagaBase: 1468.88,
    profile: { ccnl: "HV17", section: "vigilanza_armata", level: "4" }, shifts: []
  });
  assert.ok(html.includes("Minimo GPG livello 4 · competenza 2026-11"));
  assert.ok(html.includes("1468.88 €"));
  assert.ok(html.includes("Differenza rispetto al minimo · da verificare</span><b>0.00 €"));
  assert.ok(!html.includes("60.00 €"));
});

test("HV17 comparison is omitted for incomplete or non-GPG profiles", () => {
  for (const profile of [
    { ccnl: "HV17", section: "servizi_sicurezza", level: "4" },
    { ccnl: "HV17", section: "vigilanza_armata", level: "" },
    { ccnl: "", section: "vigilanza_armata", level: "4" }
  ]) {
    const html = loadForecastHarness({ profile, shifts: [] });
    assert.ok(!html.includes("Confronto informativo con il minimo HV17"));
  }
});
