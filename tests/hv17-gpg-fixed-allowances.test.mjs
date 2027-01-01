import test from "node:test";
import assert from "node:assert/strict";
import { calculateHv17GpgFixedAllowances } from "../src/core/payroll/hv17-gpg-fixed-allowances.mjs";

const archivedDayRiskRule = { id: "HV17-INDENNITA-PIANTONAMENTO-FISSO-DIURNO-065", topic: "Indennità di piantonamento fisso diurno", amount: { perServiceDay: 0.65 }, source: "Archivio HV17" };

test("calculates Sunday hourly allowance by calendar date across overnight shift", () => {
  const result = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    shifts: [{ date: "2026-09-19", type: "turno", start_time: "22:00", end_time: "06:00", is_piantonato: false }]
  });
  const sunday = result.items.find(item => item.code === "sunday_allowance");
  assert.equal(sunday.minutes, 360);
  assert.equal(sunday.amountCents, 426);
});

test("calculates fixed night allowance only with explicit fixed-post flag", () => {
  const yes = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    shifts: [{ date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00", is_piantonato: true }]
  });
  assert.equal(yes.items.find(item => item.code === "night_allowance_fixed").amountCents, 418);
  const unknown = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    shifts: [{ date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00", post: "Ospedale" }]
  });
  assert.equal(unknown.items.some(item => item.code === "night_allowance_fixed"), false);
  assert.equal(unknown.pending[0].status, "post_type_not_confirmed");
});

test("daytime risk allowance is not combined with night allowance on the same service date", () => {
  const result = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    shifts: [
      { date: "2026-09-18", type: "turno", start_time: "06:00", end_time: "14:00", is_piantonato: true },
      { date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00", is_piantonato: true }
    ]
  });
  assert.equal(result.items.filter(item => item.date === "2026-09-18" && item.code === "night_allowance_fixed").length, 1);
  assert.equal(result.items.some(item => item.code === "risk_allowance_fixed_day"), false);
});


test("calculates daytime road and anti-robbery risk allowance only with explicit service flags", () => {
  const road = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    shifts: [{ date: "2026-09-18", type: "turno", start_time: "06:00", end_time: "14:00", is_road_transport: true }]
  });
  const bank = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    shifts: [{ date: "2026-09-19", type: "turno", start_time: "06:00", end_time: "14:00", is_bank_anti_robbery: true }]
  });
  assert.equal(road.items.find(item => item.code === "risk_allowance_road_day").amountCents, 312);
  assert.equal(bank.items.find(item => item.code === "risk_allowance_road_day").amountCents, 312);
  const unknown = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    shifts: [{ date: "2026-09-20", type: "turno", start_time: "06:00", end_time: "14:00", post: "Ronda ispettiva" }]
  });
  assert.equal(unknown.items.some(item => item.code === "risk_allowance_road_day"), false);
});

test("ignores unworked rest and leave days", () => {
  const result = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    shifts: [
      { date: "2026-09-18", type: "riposo", start_time: "", end_time: "", is_piantonato: true },
      { date: "2026-09-19", type: "ferie", start_time: "", end_time: "", is_piantonato: true }
    ]
  });
  assert.equal(result.items.length, 0);
  assert.equal(result.totalCents, 0);
});


test("ignores shifts outside the requested competence month", () => {
  const result = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    archivedDayRiskRule,
    shifts: [
      { date: "2026-08-30", type: "turno", start_time: "06:00", end_time: "14:00", is_piantonato: true },
      { date: "2026-09-01", type: "turno", start_time: "06:00", end_time: "14:00", is_piantonato: true }
    ]
  });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].date, "2026-09-01");
});


test("calculates road transport night allowance only with explicit road-service flag", () => {
  const result = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    shifts: [{ date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00", is_road_transport: true }]
  });
  const road = result.items.find(item => item.code === "night_allowance_road");
  assert.equal(road.amountCents, 561);
  assert.equal(result.items.some(item => item.code === "night_allowance_fixed"), false);
  assert.equal(result.totalCents, 561);
});

test("does not infer road transport allowance from a post label", () => {
  const result = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    shifts: [{ date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00", post: "Trasporto valori" }]
  });
  assert.equal(result.items.some(item => item.code === "night_allowance_road"), false);
  assert.equal(result.pending[0].status, "post_type_not_confirmed");
});

test("attributes Sunday hours to the new competence month when a shift crosses midnight at month end", () => {
  const result = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-11-01",
    shifts: [{ date: "2026-10-31", type: "turno", start_time: "22:00", end_time: "06:00" }]
  });
  const sunday = result.items.find(item => item.code === "sunday_allowance");
  assert.ok(sunday);
  assert.equal(sunday.date, "2026-11-01");
  assert.equal(sunday.minutes, 360);
  assert.equal(sunday.amountCents, 426);
});

test("does not charge prior-month Sunday minutes to the new month when they ended before midnight", () => {
  const result = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-11-01",
    shifts: [{ date: "2026-10-31", type: "turno", start_time: "14:00", end_time: "22:00" }]
  });
  assert.equal(result.items.some(item => item.code === "sunday_allowance"), false);
});


test("does not transfer fixed-post eligibility from a daytime shift to an unrelated night shift on the same date", () => {
  const result = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    archivedDayRiskRule,
    shifts: [
      { date: "2026-09-18", type: "turno", start_time: "06:00", end_time: "14:00", is_piantonato: true },
      { date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00", post: "Ospedale" }
    ]
  });
  assert.equal(result.items.some(item => item.code === "night_allowance_fixed"), false);
  assert.equal(result.items.some(item => item.code === "risk_allowance_fixed_day"), true);
  assert.equal(result.pending.length, 1);
});

test("keeps road-night and fixed-day qualifications separate on the same service date", () => {
  const result = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    archivedDayRiskRule,
    shifts: [
      { date: "2026-09-18", type: "turno", start_time: "06:00", end_time: "14:00", is_piantonato: true },
      { date: "2026-09-18", type: "turno", start_time: "22:00", end_time: "06:00", is_road_transport: true }
    ]
  });
  assert.equal(result.items.some(item => item.code === "night_allowance_road"), true);
  assert.equal(result.items.some(item => item.code === "risk_allowance_fixed_day"), true);
  assert.equal(result.items.some(item => item.code === "night_allowance_fixed"), false);
});

test("excludes timed leave and non-work rest rows from fixed allowance calculations", () => {
  const result = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    shifts: [
      { date: "2026-09-06", type: "turno", start_time: "22:00", end_time: "06:00", is_piantonato: true },
      { date: "2026-09-07", type: "ferie", start_time: "22:00", end_time: "06:00", is_piantonato: true }
    ]
  });
  assert.equal(result.items.filter(item => item.date === "2026-09-07").length, 0);
});

test("includes user-confirmed generic worked rest in fixed allowance calculations", () => {
  const result = calculateHv17GpgFixedAllowances({
    competenceDate: "2026-09-01",
    shifts: [{
      date: "2026-09-06", type: "riposo", rest_role: "weekly_rest",
      rest_worked: true, cycle_basis: "user_confirmed",
      start_time: "22:00", end_time: "06:00", is_piantonato: true
    }]
  });
  assert.equal(result.items.some(item => item.date === "2026-09-06"), true);
});
