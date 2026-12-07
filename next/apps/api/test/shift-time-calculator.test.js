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
  assert.deepEqual(result.days.map(day => day.minutes), [720, 120, 360]);
});

test("counts only the part of a shift inside 22:00-06:00 as night", () => {
  const result = calculateShiftTotals([
    { date: "2026-12-01", shifts: [{ start: "20:00", end: "02:00" }] }
  ]);
  assert.equal(result.totalMinutes, 360);
  assert.equal(result.nightMinutes, 240);
});

test("allocates overnight hours to the correct calendar date and Sunday", () => {
  const result = calculateShiftTotals([
    { date: "2026-12-05", shifts: [{ start: "22:00", end: "06:00" }] }
  ]);
  assert.deepEqual(result.days.map(day => ({
    date: day.date, minutes: day.minutes, sundayMinutes: day.sundayMinutes,
    nightMinutes: day.nightMinutes, isSunday: day.isSunday
  })), [
    { date: "2026-12-05", minutes: 120, sundayMinutes: 0, nightMinutes: 120, isSunday: false },
    { date: "2026-12-06", minutes: 360, sundayMinutes: 360, nightMinutes: 360, isSunday: true }
  ]);
});

test("allocates holiday minutes to the holiday date during an overnight shift", () => {
  const result = calculateShiftTotals([
    { date: "2026-12-07", shifts: [{ start: "22:00", end: "06:00" }] }
  ]);
  assert.deepEqual(result.days.map(day => ({
    date: day.date, minutes: day.minutes, holidayMinutes: day.holidayMinutes,
    isNationalHoliday: day.isNationalHoliday
  })), [
    { date: "2026-12-07", minutes: 120, holidayMinutes: 0, isNationalHoliday: false },
    { date: "2026-12-08", minutes: 360, holidayMinutes: 360, isNationalHoliday: true }
  ]);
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

test("marks work performed on an explicitly declared rest day", () => {
  const result = calculateShiftTotals([
    { date: "2026-12-06", restDay: true, shifts: [{ start: "08:00", end: "14:00" }] },
    { date: "2026-12-07", restDay: true, shifts: [] }
  ]);
  assert.deepEqual(result.days.map(day => ({
    date: day.date, isRestDay: day.isRestDay, minutes: day.minutes,
    workedRestDayMinutes: day.workedRestDayMinutes
  })), [
    { date: "2026-12-06", isRestDay: true, minutes: 360, workedRestDayMinutes: 360 },
    { date: "2026-12-07", isRestDay: true, minutes: 0, workedRestDayMinutes: 0 }
  ]);
});

test("does not infer weekly rest from Sunday or national holidays", () => {
  const result = calculateShiftTotals([
    { date: "2026-12-06", shifts: [{ start: "08:00", end: "12:00" }] }
  ]);
  assert.equal(result.days[0].isSunday, true);
  assert.equal(result.days[0].isRestDay, false);
  assert.equal(result.days[0].workedRestDayMinutes, 0);
});


test("summarizes scheduled rest days and work performed on them separately", () => {
  const result = calculateShiftTotals([
    { date: "2026-12-06", restDay: true, shifts: [{ start: "08:00", end: "14:00" }] },
    { date: "2026-12-07", restDay: true, shifts: [] },
    { date: "2026-12-08", shifts: [{ start: "08:00", end: "12:00" }] }
  ]);
  assert.equal(result.restDayCount, 2);
  assert.equal(result.restDayHours, 6);
  assert.equal(result.workedRestDayHours, 6);
  assert.equal(result.sundayHours, 6);
  assert.equal(result.holidayHours, 4);
});


test("refuses ambiguous rows even if they contain a plausible date and time", () => {
  assert.throws(() => calculateShiftTotals([
    { date: "2026-12-06", shifts: [{ start: "08:00", end: "14:00" }], ambiguous: true }
  ]), /Riga turno ambigua/);
});

test("splits an overnight shift across calendar days for Sunday and holiday totals", () => {
  const result = calculateShiftTotals([
    { date: "2026-12-07", shifts: [{ start: "22:00", end: "06:00" }] }
  ]);
  assert.equal(result.totalHours, 8);
  assert.equal(result.nightHours, 8);
  assert.equal(result.sundayHours, 0);
  assert.equal(result.holidayHours, 6);
  assert.equal(result.days.length, 2);
});


test("attributes worked-rest hours only to the explicitly declared rest calendar date across midnight", () => {
  const result = calculateShiftTotals([
    { date: "2026-12-05", restDay: true, shifts: [{ start: "22:00", end: "06:00" }] }
  ]);
  assert.equal(result.totalHours, 8);
  assert.equal(result.restDayCount, 1);
  assert.equal(result.restDayHours, 2);
  assert.equal(result.workedRestDayHours, 2);
  assert.deepEqual(result.days.map(day => ({
    date: day.date, isRestDay: day.isRestDay, workedRestDayMinutes: day.workedRestDayMinutes
  })), [
    { date: "2026-12-05", isRestDay: true, workedRestDayMinutes: 120 },
    { date: "2026-12-06", isRestDay: false, workedRestDayMinutes: 0 }
  ]);
});
